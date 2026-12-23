# User Manuals — THF Locum Staff Attendance System

## 1. Admin / Super Admin
1. Sign in at the web portal using your Admin email and password.
2. Create **Locations** (`State → District → Block → Village`) with GPS coordinates and geofence radius (default `200 m`), or bulk import via `.xlsx`.
3. Create **Projects** and assign Project Managers.
4. Register **MMU Vehicles** (`UP40-MMU-001`, etc.).
5. Add **Project Coordinators**, **Project Managers**, and **Locum Staff** (or bulk import `.xlsx`). Unique Locum IDs (`THF-LC-XXXX`) are generated automatically.
6. Use the key icon to issue temporary password resets, or the phone icon to authorize device replacement (revokes old device and logs reason).
7. Download **Individual Locum** or **Consolidated Project** Excel reports from **Excel Reports**.
8. Review **Audit Logs** and configure global thresholds under **System Settings**.

## 2. Project Manager
1. View your assigned projects' KPIs on the Dashboard.
2. Create and publish daily duty assignments directly under **Assignments**.
3. Review flagged GPS / offline attendance exceptions under **Attendance & Exceptions** (inspect private selfies and distance in metres; remarks mandatory).
4. Approve or reject Coordinator/Locum correction requests under **Corrections & Approvals**. *(Self-approval is blocked by the database.)*
5. Export monthly Excel reports and inspect project audit logs.

## 3. Project Coordinator
1. View assigned locum staff under **Staff & Users**.
2. Create and publish daily assignments directly (with MMU vehicle, block, village, shift times). Overlap conflicts are automatically blocked.
3. Monitor daily attendance and missing IN/OUT entries.
4. Submit **Correction Requests** with reason and proposed times — they route automatically to the assigned Project Manager. *(PCs cannot approve corrections.)*
5. Export project reports for assigned projects.

## 4. Locum Staff (Mobile App)
1. Install the THF Locum Attendance app and sign in with your **Locum ID** (`THF-LC-XXXX`) and temporary password.
2. Change your password when prompted on first login. Your device is now bound to your Locum ID.
3. On duty days, open **Dashboard** to view your assigned vehicle, block, village, and shift.
4. Tap **MARK ATTENDANCE IN** → live front camera selfie + GPS capture. Gallery photos are disabled.
5. Tap **MARK ATTENDANCE OUT** at the end of your shift.
6. If offline, attendance is saved securely in encrypted storage and automatically syncs when internet returns.
7. Request corrections under **Request Correction** if you missed a punch.
