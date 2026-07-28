import React, { useState } from 'react'
import { supabase } from '../../services/supabaseClient'
import ReferenceDataCrud from './ReferenceDataCrud'
import CityGroupsCrud from './CityGroupsCrud'

const SUB_TABS = [
  { label: 'Centres', icon: '🏢' },
  { label: 'Online Teams', icon: '💻' },
  { label: 'Products', icon: '📦' },
  { label: 'Categories', icon: '🏷️' },
  { label: 'Financial Years', icon: '📅' },
  { label: 'Engine Rules', icon: '⚙️' },
  { label: 'City Groups', icon: '🏙️' }
]

/**
 * ReferenceDataSection component.
 * Manages the internal sub-tabs strip and initializes configuration objects
 * for each of the Supabase reference tables.
 *
 * Props:
 * @param {Array<string>} allCentres - list of offline center names.
 * @param {Array<string>} allOnlineChannels - list of online channels/teams.
 * @param {string} userEmail - Current logged in admin's email.
 */
export default function ReferenceDataSection({ allCentres = [], allOnlineChannels = [], userEmail, onDataChanged }) {
  const [activeSubTab, setActiveSubTab] = useState(0)

  // Combined dropdown list for Engine Rules final_pos select dropdown
  const combinedCentresTeams = Array.from(
    new Set([...allCentres, ...allOnlineChannels])
  ).filter(Boolean)

  return (
    <div className="space-y-6">
      {/* Sub-tab strip */}
      <div className="bg-white border border-gray-100 rounded-2xl p-3.5 shadow-sm flex gap-2 overflow-x-auto">
        {SUB_TABS.map((sub, i) => (
          <button
            key={i}
            onClick={() => setActiveSubTab(i)}
            className={`flex-shrink-0 flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap
              ${activeSubTab === i ? 'bg-blue-600 text-white shadow-md' : 'text-gray-600 hover:bg-gray-50 border border-gray-50'}`}
          >
            <span>{sub.icon}</span>
            <span>{sub.label}</span>
          </button>
        ))}
      </div>

      {/* Tab Panels */}
      {activeSubTab === 0 && (
        <ReferenceDataCrud
          tableName="centres"
          idField="id"
          title="Centres"
          subtitle="Manage offline training and corporate centers"
          orderBy="name"
          userEmail={userEmail}
          afterSaveExtra={onDataChanged}
          columns={[
            { key: 'name', label: 'Centre Name', type: 'text', required: true },
            { key: 'centre_type', label: 'Centre Type', type: 'select', options: ['COCO', 'FOFO'], required: true },
            { key: 'city', label: 'City', type: 'text' },
            { key: 'zone', label: 'Zone', type: 'text' },
            { key: 'needs_review', label: 'Needs Review', type: 'checkbox' },
            { key: 'created_via', label: 'Created Via', type: 'readonly' },
            { key: 'city_group', label: 'City Group (Read-only)', type: 'readonly' }
          ]}
        />
      )}

      {activeSubTab === 1 && (
        <ReferenceDataCrud
          tableName="online_teams"
          idField="id"
          title="Online Teams"
          subtitle="Manage departments and channels for digital/online admissions"
          orderBy="name"
          userEmail={userEmail}
          afterSaveExtra={onDataChanged}
          columns={[
            { key: 'name', label: 'Team Name', type: 'text', required: true }
          ]}
        />
      )}

      {activeSubTab === 2 && (
        <ReferenceDataCrud
          tableName="products"
          idField="id"
          title="Products"
          subtitle="Manage products and test series catalog"
          orderBy="product_name"
          userEmail={userEmail}
          afterSaveExtra={onDataChanged}
          columns={[
            { key: 'product_name', label: 'Product Name', type: 'text', required: true },
            { key: 'channel', label: 'Channel', type: 'select', options: ['offline', 'online'], required: true }
          ]}
        />
      )}

      {activeSubTab === 3 && (
        <ReferenceDataCrud
          tableName="categories"
          idField="id"
          title="Categories"
          subtitle="Manage revenue classification and reporting categories"
          orderBy="name"
          userEmail={userEmail}
          afterSaveExtra={onDataChanged}
          columns={[
            { key: 'name', label: 'Category Name', type: 'text', required: true },
            { key: 'category_type', label: 'Category Type', type: 'select', options: ['Classroom', 'Non Classroom'], required: true }
          ]}
          onBeforeSave={(formValues, isNew, originalRow) => {
            if (!isNew && originalRow) {
              if (formValues.category_type !== originalRow.category_type) {
                const ok = window.confirm(
                  "Changing this category's type affects admission counting for every sale tagged with it, past and future. Continue?"
                )
                if (!ok) {
                  return "Save cancelled: category type modification declined."
                }
              }
            }
            return null
          }}
        />
      )}

      {activeSubTab === 4 && (
        <ReferenceDataCrud
          tableName="financial_years"
          idField="fy"
          title="Financial Years"
          subtitle="Manage active accounting and budgeting periods"
          orderBy="fy"
          userEmail={userEmail}
          afterSaveExtra={onDataChanged}
          columns={[
            { key: 'fy', label: 'Financial Year Key', type: 'text', required: true, helperText: "Stored format only, e.g. 26-27 (not 'FY 26 - 27')" },
            { key: 'display_name', label: 'Display Name', type: 'text' },
            { key: 'start_date', label: 'Start Date', type: 'date' },
            { key: 'end_date', label: 'End Date', type: 'date' },
            { key: 'is_current', label: 'Is Current Year', type: 'checkbox' }
          ]}

        />
      )}

      {activeSubTab === 5 && (
        <ReferenceDataCrud
          tableName="engine_pos_rules"
          idField="id"
          title="Engine Rules"
          subtitle="Define mapping rules for translating point of sale inputs to final values"
          orderBy="frame1"
          searchable={true}
          userEmail={userEmail}
          afterSaveExtra={onDataChanged}
          lazyLoad={true}
          filterColumn="final_pos"
          filterOptions={combinedCentresTeams}
          filterLabel="Final Translation POS"
          columns={[
            { key: 'frame1', label: 'Frame 1 (POS Input)', type: 'text', required: true },
            { key: 'frame2', label: 'Frame 2 (POS Channel)', type: 'text', required: true },
            { key: 'frame3', label: 'Frame 3 (POS City)', type: 'text', required: true },
            { key: 'final_pos', label: 'Final Translation POS', type: 'select', required: true, optionsSource: () => combinedCentresTeams },
            { key: 'created_via', label: 'Created Via', type: 'readonly' },
            { key: 'created_by', label: 'Created By', type: 'readonly' },
            { key: 'last_used_at', label: 'Last Used At', type: 'readonly' }
          ]}
        />
      )}

      {activeSubTab === 6 && (
        <CityGroupsCrud allCentres={allCentres} userEmail={userEmail} afterSaveExtra={onDataChanged} />
      )}
    </div>
  )
}
