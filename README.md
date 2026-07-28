# Analytics — Sales Intelligence Platform

## Stack
- React 18 + Vite
- Tailwind CSS
- Microsoft MSAL (Azure AD login — restricted to your organisation's domain)
- Google Sheets API (sales data)
- Recharts (charts)
- Supabase (targets + user config — done setup)

## Local Development

```bash
npm install
npm run dev
# Open http://localhost:5173
```

## Environment Variables (already in .env)
```
VITE_GOOGLE_SHEETS_API_KEY=...
VITE_SHEET_ID=...
VITE_AZURE_CLIENT_ID=...
VITE_AZURE_TENANT_ID=...
VITE_SUPABASE_URL=         
VITE_SUPABASE_ANON_KEY=  
```

## Deploy to Vercel

1. Push this folder to a GitHub repo
2. Go to vercel.com → New Project → import the repo
3. In Vercel settings → Environment Variables → add all VITE_ keys from .env
4. Add Azure redirect URI: in Azure portal → App registrations → Analytics
   → Authentication → Add platform → Single Page Application → add your Vercel URL

## After Deploy — Add Azure Redirect URI
Go to Azure Portal → App Registrations → Analytics → Authentication
→ Add platform → Single Page Application → enter: https://your-vercel-url.vercel.app

## Google Sheets Data Format (Main Data tab - 13 columns)
Financial Year | Quarters | Month | CENTRE | POS | COPO/FOFO |
User Id | Product | Category | Mode | Revenue | Count | Exam Year

## Supabase Setup (next step)
1. Create free account at supabase.com
2. New project → copy URL and anon key to .env
3. Run the SQL in /supabase/schema.sql
