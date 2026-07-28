# Phase 1 Changes — Drop-in Guide
## 3 files to replace/add in your existing v13 project

---

## CHANGE 1 — RevenueChart (dual axis with admissions)

**Replace file:** `src/components/charts/RevenueChart.jsx`

### Data shape it expects (update your dataService.js):
Each monthly data point must now include:
```js
{
  month: "Apr",           // short month name
  revenue: 1200000,       // current year NET Amount sum
  prevRevenue: 900000,    // prev year NET Amount sum for same month
  admissions: 142,        // current year classroom enrollment count
  prevAdmissions: 110,    // prev year classroom count for same month
}
```

### In dataService.js — how to compute admissions:
```js
// Classroom courses (from existing CLASSROOM_TYPES constant you already have)
const CLASSROOM = [
  'Tier 1','Tier 2','Tier 3','Tier 4','OLET',
  'Crash Course','3 Year LLB','IPMAT 28','IPMAT 27','IPMAT 26',
  'IPMAT 25','IPMAT 24','Fast Track','CUET','CAT 27','CAT 26',
  'CAT 25','CAT 24'
]
// Count rows where Sub Category matches CLASSROOM list
admissions = rows.filter(r =>
  CLASSROOM.some(c => r.subCategory?.toLowerCase().includes(c.toLowerCase()))
).length
```

### Pass to component (in DashboardPage.jsx):
```jsx
<RevenueChart data={monthlyChartData} />
// monthlyChartData should be the array with the new admissions fields added
```

---

## CHANGE 2 — CentreLeaderboard (product-level YoY growth)

**Replace file:** `src/components/CentreLeaderboard.jsx`

### Data shape it expects:
```js
{
  centre: "Northgate",
  type: "COCO",            // or "FOFO"
  revenue: 18298516,
  prevRevenue: 14200000,   // same centre, same month, prev year
  admissions: 342,
  prevAdmissions: 280,
  products: {
    "Product A": { revenue: 12000000, admissions: 220 },
    "Product B":     { revenue: 3500000,  admissions: 80  },
    "Product C":    { revenue: 1500000,  admissions: 30  },
    "Product D":     { revenue: 1298516,  admissions: 12  },
  },
  prevProducts: {           // ← NEW: same structure but prev year
    "Product A": { revenue: 9000000,  admissions: 180 },
    "Product B":     { revenue: 2800000,  admissions: 60  },
    "Product C":    { revenue: 1200000,  admissions: 22  },
    "Product D":     { revenue: 1200000,  admissions: 18  },
  }
}
```

### Pass to component:
```jsx
<CentreLeaderboard data={leaderboardData} />
// Same as before — just add prevProducts to each centre object
```

---

## CHANGE 3 — CompareMode (full redesign)

**Replace file:** `src/components/CompareMode.jsx`

### Two modes built in:
- **Centre vs Centre** — pick 2–4 centres, pick a month or quarter, see all three KPIs side by side with % delta
- **Period vs Period** — pick 1 centre, pick 2–4 months or quarters, compare them

### Props it needs:
```jsx
<CompareMode
  centres={centreList}          // string[] — all centre names
  getData={getDataFn}           // function(centre, period) → { revenue, admissions, products }
  currentFY="FY 25 - 26"
/>
```

### Implement getData in DashboardPage.jsx:
```js
const getData = useCallback((centre, period) => {
  // period is either a month name ("Mar") or quarter ("Q1 (Apr–Jun)")
  const months = QUARTER_MONTHS[period] ? QUARTER_MONTHS[period] : [period]
  const rows = salesData.filter(r =>
    r.centre === centre && months.includes(r.month)
  )
  const revenue    = rows.reduce((s, r) => s + r.netAmount, 0)
  const admissions = rows.filter(r => isClassroom(r)).length
  const products   = {}
  PRODUCTS.forEach(p => {
    const pRows = rows.filter(r => r.product === p)
    products[p] = {
      revenue:    pRows.reduce((s, r) => s + r.netAmount, 0),
      admissions: pRows.filter(r => isClassroom(r)).length,
    }
  })
  return { revenue, admissions, products }
}, [salesData])
```

### QUARTER_MONTHS constant (add near top of DashboardPage.jsx):
```js
const QUARTER_MONTHS = {
  'Q1 (Apr–Jun)':  ['Apr', 'May', 'Jun'],
  'Q2 (Jul–Sep)':  ['Jul', 'Aug', 'Sep'],
  'Q3 (Oct–Dec)':  ['Oct', 'Nov', 'Dec'],
  'Q4 (Jan–Mar)':  ['Jan', 'Feb', 'Mar'],
}
```

### In DashboardPage.jsx — show CompareMode only when compare is active:
```jsx
{compareMode && (
  <CompareMode
    centres={centreList}
    getData={getData}
    currentFY={selectedFY}
  />
)}
```

---

## Summary of changes in DashboardPage.jsx

1. Add `prevProducts` field when building leaderboard data
2. Add `admissions` + `prevAdmissions` to monthly chart data
3. Add `getData` callback for CompareMode
4. Add `QUARTER_MONTHS` constant
5. Replace `<CompareMode>` usage with new props

No other files need to change.
