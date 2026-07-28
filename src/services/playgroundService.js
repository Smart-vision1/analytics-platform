import { supabase, invokeEdgeFunction } from './supabaseClient'

export async function getUserSheets(userEmail) {
  const { data, error } = await supabase
    .from('playground_sheets')
    .select('id, sheet_name, is_shared, shared_with, created_at, updated_at')
    .eq('user_email', userEmail)
    .order('updated_at', { ascending: false })

  if (error) throw new Error(error.message)
  return data || []
}

export async function getSharedWithMeSheets(userEmail) {
  const { data, error } = await supabase
    .from('playground_sheets')
    .select('id, sheet_name, is_shared, shared_with, created_at, updated_at')
    .eq('is_shared', true)
    .contains('shared_with', [userEmail])
    .order('updated_at', { ascending: false })

  if (error) throw new Error(error.message)
  return data || []
}

export async function getSheetById(id) {
  const { data, error } = await supabase
    .from('playground_sheets')
    .select('*')
    .eq('id', id)
    .single()

  if (error) throw new Error(error.message)
  return data
}

export async function saveSheet(sheetObj) {
  const payload = {
    sheet_name: sheetObj.sheet_name,
    sheet_data: sheetObj.sheet_data,
    is_shared: sheetObj.is_shared ?? false,
    shared_with: sheetObj.shared_with ?? [],
    user_email: sheetObj.user_email,
  }

  if (sheetObj.id) {
    return await invokeEdgeFunction('admin-playground', {
      method: 'PUT',
      body: {
        id: sheetObj.id,
        ...payload
      }
    })
  } else {
    return await invokeEdgeFunction('admin-playground', {
      method: 'POST',
      body: payload
    })
  }
}

export async function deleteSheet(id, userEmail) {
  await invokeEdgeFunction('admin-playground', {
    method: 'DELETE',
    body: { id }
  })
  return true
}

export async function shareSheet(id, userEmail, emailsArray) {
  return await invokeEdgeFunction('admin-playground', {
    method: 'PATCH',
    body: {
      id,
      shared_with: emailsArray
    }
  })
}

