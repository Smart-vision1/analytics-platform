import React, { useState, useEffect, useRef, useMemo } from 'react'
import {
  ResponsiveContainer,
  LineChart, Line,
  BarChart, Bar,
  AreaChart, Area,
  ComposedChart,
  ScatterChart, Scatter,
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  PieChart, Pie, Cell,
  RadialBarChart, RadialBar,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend
} from 'recharts'
import html2canvas from 'html2canvas'
import { jsPDF } from 'jspdf'

const CHART_TYPES = ['Line', 'Bar', 'Area', 'Composed', 'Scatter', 'Radar', 'Pie', 'Radial']
const CHART_COLORS = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#e11d48', '#14b8a6']

export default function ChartPanel({
  columns,
  rows,
  isFullScreen,
  onToggleFullScreen,
  onClose
}) {
  const chartContainerRef = useRef(null)

  const dimensionCols = useMemo(() => columns.filter(c => c.type === 'dimension'), [columns])
  const metricCols = useMemo(() => columns.filter(c => c.type === 'metric'), [columns])

  // States
  const [chartType, setChartType] = useState('Bar')
  const [xAxisCol, setXAxisCol] = useState('')
  const [yAxisCols, setYAxisCols] = useState([])

  // 1. Auto-suggest chart type & configure defaults
  useEffect(() => {
    if (columns.length === 0) return

    let suggestedType = 'Bar'
    if (dimensionCols.length > 0) {
      const primaryDim = dimensionCols[0]
      const headerLower = (primaryDim.header || '').toLowerCase()
      const isTimeDim = headerLower.includes('month') || headerLower.includes('fy') || headerLower.includes('year')

      if (isTimeDim && metricCols.length === 1) {
        suggestedType = 'Line'
      } else if (!isTimeDim && metricCols.length === 1) {
        suggestedType = 'Bar'
      } else if (!isTimeDim && metricCols.length >= 2) {
        suggestedType = 'Composed'
      }
    } else {
      if (metricCols.length > 0) {
        suggestedType = 'Radar'
      }
    }

    if (metricCols.length === 1) {
      const metricHeader = (metricCols[0].header || '').toLowerCase()
      if (metricHeader.includes('%') || metricHeader.includes('pct') || metricHeader.includes('arpu')) {
        suggestedType = 'Area'
      }
    }

    setChartType(suggestedType)

    // Set Default X Axis Column (First dimension column or first column overall)
    if (dimensionCols.length > 0) {
      setXAxisCol(dimensionCols[0].header || dimensionCols[0].id)
    } else if (columns.length > 0) {
      setXAxisCol(columns[0].header || columns[0].id)
    }

    // Set Default Y Axis Columns (All metric columns or first metric column)
    if (metricCols.length > 0) {
      setYAxisCols(metricCols.map(c => c.header || c.id))
    } else if (columns.length > 0) {
      setYAxisCols([columns[0].header || columns[0].id])
    }
  }, [columns, dimensionCols, metricCols])

  // 2. Prepare Data for Recharts
  const chartData = useMemo(() => {
    return rows.map(r => {
      const obj = {}
      columns.forEach(col => {
        const key = col.header || col.id
        if (col.type === 'dimension') {
          obj[key] = r.dimensionValues[col.id]
        } else {
          obj[key] = Number(r.metricValues[col.id]) || 0
        }
      })
      return obj
    })
  }, [rows, columns])

  // Handle Multi-Select for Y-Axis
  const handleYAxisToggle = (header) => {
    setYAxisCols(prev =>
      prev.includes(header) ? prev.filter(h => h !== header) : [...prev, header]
    )
  }

  // Export as PNG
  const exportPNG = () => {
    if (!chartContainerRef.current) return
    html2canvas(chartContainerRef.current, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff'
    }).then(canvas => {
      const link = document.createElement('a')
      link.download = 'chart.png'
      link.href = canvas.toDataURL('image/png')
      link.click()
    })
  }

  // Export as PDF
  const exportPDF = () => {
    if (!chartContainerRef.current) return
    html2canvas(chartContainerRef.current, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff'
    }).then(canvas => {
      const imgData = canvas.toDataURL('image/png')
      const pdf = new jsPDF('l', 'mm', 'a4')
      const imgWidth = 277
      const imgHeight = (canvas.height * imgWidth) / canvas.width
      pdf.addImage(imgData, 'PNG', 10, 10, imgWidth, imgHeight)
      pdf.save('chart.pdf')
    })
  }

  // Render proper chart based on selected type
  const renderChart = () => {
    if (chartData.length === 0) {
      return (
        <div className="flex items-center justify-center h-full text-xs text-gray-400 italic">
          No data available to plot
        </div>
      )
    }

    const commonProps = {
      data: chartData,
      margin: { top: 10, right: 30, left: 10, bottom: 5 }
    }

    switch (chartType) {
      case 'Line':
        return (
          <LineChart {...commonProps}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f3f4f6" />
            <XAxis dataKey={xAxisCol} stroke="#9ca3af" fontSize={10} tickLine={false} />
            <YAxis stroke="#9ca3af" fontSize={10} tickLine={false} />
            <Tooltip />
            <Legend wrapperStyle={{ fontSize: '11px' }} />
            {yAxisCols.map((col, idx) => (
              <Line
                key={col}
                type="monotone"
                dataKey={col}
                stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                strokeWidth={2.5}
                dot={{ r: 4 }}
                activeDot={{ r: 6 }}
              />
            ))}
          </LineChart>
        )
      case 'Bar':
        return (
          <BarChart {...commonProps}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f3f4f6" />
            <XAxis dataKey={xAxisCol} stroke="#9ca3af" fontSize={10} tickLine={false} />
            <YAxis stroke="#9ca3af" fontSize={10} tickLine={false} />
            <Tooltip />
            <Legend wrapperStyle={{ fontSize: '11px' }} />
            {yAxisCols.map((col, idx) => (
              <Bar
                key={col}
                dataKey={col}
                fill={CHART_COLORS[idx % CHART_COLORS.length]}
                radius={[4, 4, 0, 0]}
              />
            ))}
          </BarChart>
        )
      case 'Area':
        return (
          <AreaChart {...commonProps}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f3f4f6" />
            <XAxis dataKey={xAxisCol} stroke="#9ca3af" fontSize={10} tickLine={false} />
            <YAxis stroke="#9ca3af" fontSize={10} tickLine={false} />
            <Tooltip />
            <Legend wrapperStyle={{ fontSize: '11px' }} />
            {yAxisCols.map((col, idx) => (
              <Area
                key={col}
                type="monotone"
                dataKey={col}
                stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                fill={CHART_COLORS[idx % CHART_COLORS.length]}
                fillOpacity={0.15}
              />
            ))}
          </AreaChart>
        )
      case 'Composed':
        return (
          <ComposedChart {...commonProps}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f3f4f6" />
            <XAxis dataKey={xAxisCol} stroke="#9ca3af" fontSize={10} tickLine={false} />
            <YAxis stroke="#9ca3af" fontSize={10} tickLine={false} />
            <Tooltip />
            <Legend wrapperStyle={{ fontSize: '11px' }} />
            {yAxisCols.map((col, idx) => {
              if (idx === 0) {
                return (
                  <Bar
                    key={col}
                    dataKey={col}
                    fill={CHART_COLORS[0]}
                    radius={[4, 4, 0, 0]}
                  />
                )
              }
              return (
                <Line
                  key={col}
                  type="monotone"
                  dataKey={col}
                  stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                  strokeWidth={2}
                />
              )
            })}
          </ComposedChart>
        )
      case 'Scatter':
        return (
          <ScatterChart {...commonProps}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
            <XAxis dataKey={xAxisCol} stroke="#9ca3af" fontSize={10} name="X Axis" />
            <YAxis stroke="#9ca3af" fontSize={10} name="Y Axis" />
            <Tooltip cursor={{ strokeDasharray: '3 3' }} />
            <Legend wrapperStyle={{ fontSize: '11px' }} />
            {yAxisCols.map((col, idx) => (
              <Scatter
                key={col}
                name={col}
                data={chartData}
                fill={CHART_COLORS[idx % CHART_COLORS.length]}
              />
            ))}
          </ScatterChart>
        )
      case 'Radar':
        return (
          <RadarChart {...commonProps} outerRadius="80%">
            <PolarGrid stroke="#e5e7eb" />
            <PolarAngleAxis dataKey={xAxisCol} fontSize={9} />
            <PolarRadiusAxis fontSize={9} />
            <Tooltip />
            <Legend wrapperStyle={{ fontSize: '11px' }} />
            {yAxisCols.map((col, idx) => (
              <Radar
                key={col}
                name={col}
                dataKey={col}
                stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                fill={CHART_COLORS[idx % CHART_COLORS.length]}
                fillOpacity={0.3}
              />
            ))}
          </RadarChart>
        )
      case 'Pie':
        const pieDataKey = yAxisCols[0] || (columns[0]?.header || columns[0]?.id)
        return (
          <PieChart {...commonProps}>
            <Tooltip />
            <Legend wrapperStyle={{ fontSize: '11px' }} />
            <Pie
              data={chartData}
              dataKey={pieDataKey}
              nameKey={xAxisCol}
              cx="50%"
              cy="50%"
              outerRadius={isFullScreen ? 120 : 80}
              fill="#2563eb"
              label={{ fontSize: 9 }}
            >
              {chartData.map((entry, idx) => (
                <Cell key={`cell-${idx}`} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
              ))}
            </Pie>
          </PieChart>
        )
      case 'Radial':
        const radialDataKey = yAxisCols[0] || (columns[0]?.header || columns[0]?.id)
        return (
          <RadialBarChart
            {...commonProps}
            cx="50%"
            cy="50%"
            innerRadius="20%"
            outerRadius="90%"
            barSize={10}
          >
            <Tooltip />
            <Legend wrapperStyle={{ fontSize: '11px' }} />
            <RadialBar
              minAngle={15}
              label={{ position: 'insideStart', fill: '#fff', fontSize: 9 }}
              background
              clockWise
              dataKey={radialDataKey}
            >
              {chartData.map((entry, idx) => (
                <Cell key={`cell-${idx}`} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
              ))}
            </RadialBar>
          </RadialBarChart>
        )
      default:
        return null
    }
  }

  return (
    <div
      className={`bg-white border-t border-gray-200 select-none flex flex-col ${
        isFullScreen ? 'fixed inset-0 z-50 p-6' : 'h-[360px] p-4'
      }`}
    >
      {/* Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-gray-100 flex-shrink-0">
        <div className="flex items-center gap-3 flex-wrap">
          {/* Chart Type Dropdown */}
          <div className="flex items-center gap-1.5 text-xs">
            <span className="font-semibold text-gray-500">Type:</span>
            <select
              value={chartType}
              onChange={(e) => setChartType(e.target.value)}
              className="bg-gray-50 border border-gray-300 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-blue-500 text-gray-700 font-semibold"
            >
              {CHART_TYPES.map(t => <option key={t} value={t}>{t} Chart</option>)}
            </select>
          </div>

          {/* X Axis Dropdown */}
          <div className="flex items-center gap-1.5 text-xs">
            <span className="font-semibold text-gray-500">X-Axis:</span>
            <select
              value={xAxisCol}
              onChange={(e) => setXAxisCol(e.target.value)}
              className="bg-gray-50 border border-gray-300 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-blue-500 text-gray-700"
            >
              {columns.map(col => (
                <option key={col.id} value={col.header || col.id}>
                  {col.header || col.id}
                </option>
              ))}
            </select>
          </div>

          {/* Y Axis Columns Selector */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold text-gray-500">Y-Axis:</span>
            <div className="flex items-center gap-1.5 flex-wrap">
              {columns.map(col => {
                const header = col.header || col.id
                const active = yAxisCols.includes(header)
                return (
                  <button
                    key={col.id}
                    onClick={() => handleYAxisToggle(header)}
                    className={`px-2 py-1 rounded text-[10px] font-semibold transition-all border ${
                      active
                        ? 'bg-blue-50 border-blue-500 text-blue-700 font-bold'
                        : 'bg-white border-gray-200 text-gray-500 hover:border-gray-300'
                    }`}
                  >
                    {header}
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2">
          {/* PNG Export */}
          <button
            onClick={exportPNG}
            className="px-2.5 py-1.5 border border-gray-300 text-gray-700 hover:bg-gray-100 rounded text-xs font-semibold transition-all flex items-center gap-1 shadow-sm active:scale-95"
            title="Download PNG"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            PNG
          </button>

          {/* PDF Export */}
          <button
            onClick={exportPDF}
            className="px-2.5 py-1.5 border border-gray-300 text-gray-700 hover:bg-gray-100 rounded text-xs font-semibold transition-all flex items-center gap-1 shadow-sm active:scale-95"
            title="Download PDF"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
            </svg>
            PDF
          </button>

          {/* Full Screen Toggle */}
          <button
            onClick={onToggleFullScreen}
            className="px-2.5 py-1.5 border border-gray-300 text-gray-700 hover:bg-gray-100 rounded text-xs font-semibold transition-all flex items-center gap-1 shadow-sm active:scale-95"
          >
            {isFullScreen ? 'Exit Full' : 'Maximize'}
          </button>

          {/* Close Panel */}
          <button
            onClick={onClose}
            className="p-1.5 border border-gray-300 text-gray-500 hover:text-red-500 hover:border-red-300 rounded transition-all active:scale-95"
            title="Close chart panel"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      {/* Chart Canvas */}
      <div ref={chartContainerRef} className="flex-1 min-h-0 pt-4 bg-white">
        <ResponsiveContainer width="100%" height="95%">
          {renderChart()}
        </ResponsiveContainer>
      </div>
    </div>
  )
}
