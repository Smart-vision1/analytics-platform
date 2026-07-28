import { HyperFormula } from 'hyperformula'
import { useEffect, useRef, useState, useCallback } from 'react'

export function initEngine(gridData) {
  const arrayData = (gridData && gridData.length > 0) ? gridData : [['']];
  return HyperFormula.buildFromArray(arrayData, {
    licenseKey: 'gpl-v3'
  });
}

export function evaluateFormula(hf, formula, context) {
  if (!hf) return '';
  try {
    const formattedFormula = formula.startsWith('=') ? formula : '=' + formula;
    const result = hf.calculateFormula(formattedFormula, 0);
    if (result && typeof result === 'object' && result.constructor && result.constructor.name === 'CellError') {
      return result.value;
    }
    return result;
  } catch (e) {
    return '#ERROR!';
  }
}

export function getCellValue(hf, row, col) {
  if (!hf) return '';
  try {
    const val = hf.getCellValue({ sheet: 0, col, row });
    if (val && typeof val === 'object' && val.constructor && val.constructor.name === 'CellError') {
      return val.value;
    }
    return val;
  } catch (e) {
    return '';
  }
}

export function destroyEngine(hf) {
  if (hf) {
    hf.destroy();
  }
}

export function useHyperFormula(gridData) {
  const hfRef = useRef(null);
  const [engineReady, setEngineReady] = useState(false);
  const timerRef = useRef(null);

  const init = useCallback((data) => {
    if (hfRef.current) {
      hfRef.current.destroy();
      hfRef.current = null;
    }
    try {
      const arrayData = (data && data.length > 0) ? data : [['']];
      hfRef.current = HyperFormula.buildFromArray(arrayData, {
        licenseKey: 'gpl-v3'
      });
      setEngineReady(true);
    } catch (e) {
      console.error('HyperFormula init error:', e);
    }
  }, []);

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);

    timerRef.current = setTimeout(() => {
      init(gridData);
    }, 500);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [gridData, init]);

  useEffect(() => {
    return () => {
      if (hfRef.current) {
        hfRef.current.destroy();
      }
    };
  }, []);

  const localEvaluateFormula = useCallback((formula, context) => {
    return evaluateFormula(hfRef.current, formula, context);
  }, []);

  const localGetCellValue = useCallback((row, col) => {
    return getCellValue(hfRef.current, row, col);
  }, []);

  const updateCell = useCallback((row, col, value) => {
    if (!hfRef.current) return;
    try {
      hfRef.current.setCellContents({ sheet: 0, col, row }, [[value]]);
    } catch (e) {
      console.error('HyperFormula updateCell error:', e);
    }
  }, []);

  return {
    evaluateFormula: localEvaluateFormula,
    getCellValue: localGetCellValue,
    updateCell,
    engineReady
  };
}
