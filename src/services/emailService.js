import { InteractionRequiredAuthError } from '@azure/msal-browser'
import { ALL_PAGES } from '../constants/pages'

/**
 * Sends an automated welcome/access email to a newly created user via Microsoft Graph API.
 * 
 * @param {object} msalInstance - The MSAL PublicClientApplication instance.
 * @param {object} account - The active MSAL account to acquire token for.
 * @param {object} payload - The user details and access parameters.
 * @returns {Promise<{success: boolean, error?: string}>}
 */
export async function sendAccessEmail(msalInstance, account, payload) {
  const {
    toEmail,
    toName,
    role,
    centresUnrestricted,
    assignedCentres,
    teamsUnrestricted,
    assignedTeams,
    assignedPages,
    extraCc
  } = payload

  try {
    // 1. Acquire access token for Mail.Send scope
    let tokenResponse
    const scopes = ['Mail.Send']
    
    try {
      tokenResponse = await msalInstance.acquireTokenSilent({
        scopes,
        account
      })
    } catch (silentError) {
      if (silentError instanceof InteractionRequiredAuthError || silentError.name === 'InteractionRequiredAuthError') {
        tokenResponse = await msalInstance.acquireTokenPopup({
          scopes,
          account
        })
      } else {
        return { success: false, error: `Silent auth token acquisition failed: ${silentError.message || silentError}` }
      }
    }

    const token = tokenResponse.accessToken

    // 2. Format fields for the email body
    const roleLabel = role
      ? role.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ')
      : ''

    const centresLine = centresUnrestricted
      ? 'All Centres'
      : (assignedCentres && assignedCentres.length > 0 ? assignedCentres.join(', ') : 'None')

    const pagesLine = assignedPages && assignedPages.length > 0
      ? assignedPages.map(p => {
          const found = ALL_PAGES.find(ap => ap.path === p)
          return found ? found.label : p
        }).join(', ')
      : 'All'

    const teamsLine = !teamsUnrestricted
      ? (assignedTeams && assignedTeams.length > 0 ? assignedTeams.join(', ') : 'None')
      : null

    const ccList = [
      'admin1@example.com',
      'admin2@example.com',
      ...(extraCc ? [extraCc] : [])
    ]

    // 3. Build HTML Body matching requested structure
    const htmlBody = `
      <p>Hi ${toName},</p>
      <p>Your access to Analytics has been successfully provisioned.</p>
      
      <p><strong>Login Details</strong></p>
      <ul>
        <li>Email ID: ${toEmail}</li>
        <li>Portal: <a href="https://your-analytics-portal.vercel.app">your-analytics-portal.vercel.app</a></li>
      </ul>

      <p><strong>How to Access</strong></p>
      <ol>
        <li>Open the Analytics portal.</li>
        <li>Click "Sign in with Microsoft".</li>
        <li>Log in using the email address mentioned above.</li>
      </ol>

      <p><strong>Access Permissions</strong></p>
      <p>You have been granted access to:</p>
      <ul>
        <li>Role: ${roleLabel}</li>
        <li>Centres: ${centresLine}</li>
        ${teamsLine !== null ? `<li>Teams: ${teamsLine}</li>` : ''}
        <li>Pages/Modules: ${pagesLine}</li>
      </ul>

      <p>Please ensure you use the authorized email address to access the platform.<br />
      If you experience any issues or require additional access, please reach out to the admin team for assistance.</p>

      <p>Best Regards,<br />
      Admin Team<br />
      Business Operations<br />
      Email: admin@example.com</p>
    `.trim()

    // 4. Send email via Microsoft Graph API
    const response = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        message: {
          subject: 'Your Analytics Access Has Been Activated',
          body: {
            contentType: 'HTML',
            content: htmlBody
          },
          toRecipients: [{ emailAddress: { address: toEmail } }],
          ccRecipients: ccList.map(email => ({ emailAddress: { address: email } }))
        },
        saveToSentItems: true
      })
    })

    if (response.status === 202) {
      return { success: true }
    } else {
      let errorMsg = `HTTP Error ${response.status}: ${response.statusText}`
      try {
        const errJson = await response.json()
        if (errJson?.error?.message) {
          errorMsg = errJson.error.message
        }
      } catch (_) {}
      return { success: false, error: errorMsg }
    }

  } catch (err) {
    return { success: false, error: err.message || 'An unexpected error occurred during email transmission' }
  }
}
