import { PublicClientApplication } from '@azure/msal-browser'

export const msalConfig = {
  auth: {
    clientId: import.meta.env.VITE_AZURE_CLIENT_ID,
    authority: 'https://login.microsoftonline.com/organizations',
    redirectUri: window.location.origin,
  },
  cache: {
    cacheLocation: 'sessionStorage',
    storeAuthStateInCookie: false,
  },
}

export const msalInstance = new PublicClientApplication(msalConfig)

export const loginRequest = {
  scopes: ['User.Read'],
}

const ALLOWED_DOMAINS = ['@example.com']

export function isAuthorizedUser(account) {
  if (!account) return false
  const email = (account.username || '').toLowerCase()
  return ALLOWED_DOMAINS.some(d => email.endsWith(d))
}

export async function getMsalToken() {
  const accounts = msalInstance.getAllAccounts()
  if (accounts.length === 0) return null
  const account = accounts[0]
  try {
    const response = await msalInstance.acquireTokenSilent({
      scopes: ['User.Read'],
      account: account
    })
    return response.idToken
  } catch (e) {
    console.warn('acquireTokenSilent failed:', e)
    // If silent fails, we can fall back to checking if there is a token in sessionStorage
    // But acquireTokenSilent is the standard way.
    return null
  }
}

