const DIMENSION_MAP = {
  'centre': r => r.centre,
  'center': r => r.centre,
  'product': r => r.product,
  'month': r => r.monthLabel || (r.month instanceof Date ? r.monthLabel : r.month),
  'fy': r => r.financialYear || r.fy,
  'financial year': r => r.financialYear || r.fy,
  'category': r => r.category,
  'coco/fofo': r => r.cocoFofo,
  'type': r => r.cocoFofo,
  'mode': r => r.mode,
  'exam year': r => r.examYear,
  'examyear': r => r.examYear,
}

const METRIC_MAP = {
  'revenue': (rows, classroomCatsSet) => rows.reduce((s, r) => s + (r.revenue || 0), 0),
  'admissions': (rows, classroomCatsSet) => rows.filter(r => {
    const cat = (r.category || '').trim().toLowerCase();
    return classroomCatsSet.has(cat) && r.cocoFofo !== 'Online';
  }).length,
  'count': (rows, classroomCatsSet) => rows.filter(r => {
    const cat = (r.category || '').trim().toLowerCase();
    return classroomCatsSet.has(cat) && r.cocoFofo !== 'Online';
  }).length,
  'arpu': (rows, classroomCatsSet) => {
    const rev = rows.reduce((s, r) => s + (r.revenue || 0), 0);
    const adm = rows.filter(r => {
      const cat = (r.category || '').trim().toLowerCase();
      return classroomCatsSet.has(cat) && r.cocoFofo !== 'Online';
    }).length;
    return adm > 0 ? rev / adm : 0;
  },
  'target': (rows, classroomCatsSet) => rows.reduce((s, r) => s + (r.target || 0), 0),
}

function matchFilter(r, filter) {
  if (!filter) return true;

  if (filter.fy && filter.fy !== 'All') {
    const rowFY = r.financialYear || r.fy;
    if (rowFY !== filter.fy) return false;
  }

  if (filter.months && Array.isArray(filter.months) && filter.months.length > 0) {
    if (!filter.months.includes(r.monthLabel)) return false;
  }

  if (filter.products && Array.isArray(filter.products) && filter.products.length > 0) {
    if (!filter.products.includes(r.product)) return false;
  }

  if (filter.cocoFofo && filter.cocoFofo !== 'All') {
    if (r.cocoFofo !== filter.cocoFofo) return false;
  }

  if (filter.centres && Array.isArray(filter.centres) && filter.centres.length > 0) {
    if (!filter.centres.includes(r.centre)) return false;
  }

  return true;
}

export function resolveGridData({ columns, globalFilters, salesData, classroomCatsSet, allowedCentres }) {
  if (!salesData || !Array.isArray(salesData)) {
    return { rows: [], columnDefs: columns };
  }

  const classroomSet = classroomCatsSet || new Set();

  // Scope to allowedCentres for RBAC
  let scopedSalesData = salesData;
  if (allowedCentres && allowedCentres.length > 0) {
    scopedSalesData = salesData.filter(r => {
      if (r.cocoFofo === 'Online') return true;
      return allowedCentres.includes(r.centre);
    });
  }

  const dimensionCols = columns.filter(col => col.type === 'dimension');

  // Helpers to fetch dimension accessor
  const getDimValue = (col, r) => {
    const headerLower = (col.header || '').trim().toLowerCase();
    let mapper = null;
    for (const key of Object.keys(DIMENSION_MAP)) {
      if (headerLower.includes(key)) {
        mapper = DIMENSION_MAP[key];
        break;
      }
    }
    if (!mapper) {
      mapper = row => row[col.header] || row[col.id] || '';
    }
    return mapper(r);
  };

  // 1. Build unique keys from dimensions (using globalFilters for initial filtering)
  const uniqueKeysMap = new Map();
  const fyFilter = globalFilters && globalFilters.fy ? { fy: globalFilters.fy } : null;

  for (const r of scopedSalesData) {
    if (fyFilter && !matchFilter(r, fyFilter)) continue;

    let matchesDimensions = true;
    const dimValues = {};

    for (const col of dimensionCols) {
      if (col.filters && !matchFilter(r, col.filters)) {
        matchesDimensions = false;
        break;
      }
      const val = getDimValue(col, r);
      dimValues[col.id] = val !== undefined && val !== null ? String(val) : '';
    }

    if (!matchesDimensions) continue;

    const key = dimensionCols.map(col => dimValues[col.id]).join(' || ');
    if (!uniqueKeysMap.has(key)) {
      uniqueKeysMap.set(key, {
        id: key,
        dimensionValues: dimValues,
      });
    }
  }

  if (dimensionCols.length === 0 && columns.length > 0) {
    const key = 'Grand Total';
    uniqueKeysMap.set(key, {
      id: key,
      dimensionValues: {},
    });
  }

  const rows = [];

  // Initialize rows with dimension values
  for (const [key, groupObj] of uniqueKeysMap.entries()) {
    const metricValues = {};

    // First populate dimension values in metricValues object
    for (const col of columns) {
      if (col.type === 'dimension') {
        metricValues[col.id] = groupObj.dimensionValues[col.id] || '';
      } else {
        metricValues[col.id] = '';
      }
    }

    rows.push({
      id: key,
      dimensionValues: groupObj.dimensionValues,
      metricValues: metricValues,
    });
  }

  // 2. Populate metric columns per row based on that column's effective filter
  for (const col of columns) {
    if (col.type === 'metric') {
      const colFilter = col.filters || globalFilters;
      const filteredSales = scopedSalesData.filter(r => matchFilter(r, colFilter));

      for (const row of rows) {
        const rowSales = filteredSales.filter(r => {
          if (dimensionCols.length === 0) return true;
          for (const dimCol of dimensionCols) {
            const rVal = getDimValue(dimCol, r);
            const gVal = row.dimensionValues[dimCol.id];
            if (String(rVal ?? '') !== String(gVal ?? '')) {
              return false;
            }
          }
          return true;
        });

        const headerLower = (col.header || '').trim().toLowerCase();
        let value = 0;

        if (headerLower.includes('revenue')) {
          value = rowSales.reduce((sum, r) => sum + (r.revenue || 0), 0);
        } else if (headerLower.includes('admissions') || headerLower.includes('count')) {
          value = rowSales.filter(r => {
            const cat = (r.category || '').trim();
            const catLower = cat.toLowerCase();
            return classroomSet.has(cat) || classroomSet.has(catLower);
          }).length;
        } else if (headerLower.includes('arpu')) {
          const rev = rowSales.reduce((sum, r) => sum + (r.revenue || 0), 0);
          const adm = rowSales.filter(r => {
            const cat = (r.category || '').trim();
            const catLower = cat.toLowerCase();
            return classroomSet.has(cat) || classroomSet.has(catLower);
          }).length;
          value = adm > 0 ? rev / adm : 0;
        } else if (headerLower.includes('target')) {
          value = rowSales.reduce((sum, r) => sum + (r.target || 0), 0);
        }

        row.metricValues[col.id] = value;
      }
    }
  }

  return {
    rows,
    columnDefs: columns,
  };
}
