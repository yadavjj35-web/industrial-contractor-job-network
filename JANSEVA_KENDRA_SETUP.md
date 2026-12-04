# Jan Seva Kendra Partner Module

This module adds a separate Jan Seva Kendra partner login, worker attribution and commission ledger to the existing Industrial Contractor Job Network backend.

## Important behaviour
- Existing public applications remain Public when no `referralCode` is supplied.
- A referral code is accepted only with a valid Jan Seva Kendra JWT whose center owns that code.
- Contractor referrals and Contractor Wallet/Monthly Reward logic remain separate.
- Jan Seva Kendra commissions are created once when its Referral changes to `Joined`, using the center's configured `commissionPerJoining`.
- Commission payout is manual: Pending -> Approved -> Paid. Marking Paid requires an Admin action.
- Monthly Reward creation explicitly skips `source: "JanSevaKendra"`.

## Backend files added
- `backend/models/JanSevaKendra.js`
- `backend/models/JanSevaKendraCommission.js`
- `backend/middleware/janSevaAuthMiddleware.js`
- `backend/routes/janSevaRoutes.js`
- `backend/routes/janSevaAdminRoutes.js`

Existing models/routes/server are updated to save and preserve center attribution and prevent Jan Seva Kendra records entering Contractor Monthly Rewards.

## Deploy
1. Replace the corresponding backend files with this package's files.
2. Keep your existing `.env` values. `JWT_SECRET` must remain configured.
3. Run `npm install` if dependencies are not installed, then deploy/restart the backend.
4. MongoDB creates the new collections automatically on first use. Existing records are not deleted.
5. Admin creates a center at `POST /api/admin/janseva` using the existing Admin Bearer token.

## Admin API
- `POST /api/admin/janseva` create center
  - body: `ownerName, centerName, mobile, whatsapp, address, referralCode, password, commissionPerJoining`
- `GET /api/admin/janseva` list centers and summary
- `PATCH /api/admin/janseva/:id` update center/rate/active state/password
- `GET /api/admin/janseva/:id/applications`
- `GET /api/admin/janseva/commissions/list`
- `PATCH /api/admin/janseva/commissions/:id/status` body `{ "status": "Approved" | "Rejected" }`
- `PATCH /api/admin/janseva/commissions/:id/paid` body `{ "paymentReference": "UTR..." }`

## Partner API
- `POST /api/janseva/login` body `{ "mobile": "...", "password": "..." }`
- `GET /api/janseva/me`
- `GET /api/janseva/jobs?q=...`
- `GET /api/janseva/applications`
- `GET /api/janseva/commissions`

Worker registration continues through existing `POST /api/public-worker/apply`. Partner portal sends the center's referral code and partner JWT in the Authorization header.

## Frontend
- `frontend/janseva-partner.html`: partner login, job search, worker registration, applications and commission statement.
- `frontend/admin-janseva.html`: admin center creation, rate/status update and commission approvals/payment marking.

Both HTML pages use the existing backend URL default from `frontend/js/config.js` pattern. If your deployed backend URL differs, update the `API` constant in the relevant page.

## Commission policy
The amount per joining was not specified by the project owner. It is therefore configured per center by Admin; default is ₹0, which intentionally prevents accidental commission creation until Admin sets a rate.
