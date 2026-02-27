# Phase 2B.2: Payroll Run API Endpoints

## Overview

This document describes the REST API endpoints for the payroll run system. These endpoints expose the functionality implemented in Phase 2B.1 services (PayrollRunService, PayrollCalculationService, PayrollApprovalService).

**Base Path:** `/api/payroll`

**Authentication:** All endpoints require JWT authentication via `Authorization: Bearer <token>` header.

**Permission System:** Uses RBAC middleware with the following permissions:
- `INITIATE_PAYROLL` - Start payroll runs (HR Manager, Payroll Officer)
- `VIEW_PAYROLL` - View payroll runs (All management roles + HR)
- `APPROVE_PAYROLL_EXECUTIVE` - CEO/Managing Director approval
- `APPROVE_PAYROLL_FINANCE` - Finance Manager/CFO approval
- `PROCESS_BANK_PAYMENT` - Process payments (Finance Manager)

---

## API Endpoints

### 1. Generate Payroll Run

**POST** `/api/payroll/runs/generate`

Generate a new payroll run for all active employees in a company.

**Permission Required:** `INITIATE_PAYROLL`

**Request Body:**
```json
{
  "companyId": 1,
  "month": 2,
  "year": 2026
}
```

**Validation:**
- `companyId`, `month`, `year` are required
- `month` must be 1-12
- HR Managers can only generate for their own company
- Duplicate detection: Cannot create same month/year twice

**Success Response (201 Created):**
```json
{
  "message": "Payroll run generated successfully",
  "data": {
    "payrollRun": {
      "id": 123,
      "companyId": 1,
      "month": 2,
      "year": 2026,
      "status": "DRAFT",
      "employeeCount": 45,
      "totalBasicSalary": 2500000.00,
      "totalGrossSalary": 3200000.00,
      "totalNetSalary": 2450000.00,
      "totalAllowances": 700000.00,
      "totalDeductions": 750000.00,
      "totalEmployerContributions": 450000.00,
      "createdAt": "2026-02-25T10:30:00Z"
    },
    "items": [...],
    "totals": {...}
  }
}
```

**Error Responses:**
- `400 Bad Request` - Invalid input (missing fields, invalid month)
- `401 Unauthorized` - User not authenticated
- `403 Forbidden` - User lacks permission or access to company
- `409 Conflict` - Payroll for this month/year already exists
- `500 Internal Server Error` - Generation failed

**What Happens:**
1. Creates PayrollRun in DRAFT status
2. Fetches all active employees in company
3. Calculates payroll for each employee:
   - Queries attendance records
   - Queries leave requests
   - Calculates working days (excludes weekends)
   - Applies salary proration for absences/unpaid leave
   - Calculates PAYE, NSSF, NHIF deductions
4. Creates PayrollItem for each employee with data snapshots
5. Aggregates financial totals

---

### 2. List Payroll Runs

**GET** `/api/payroll/runs`

Get all payroll runs with optional filters and pagination.

**Permission Required:** `VIEW_PAYROLL`

**Query Parameters:**
- `companyId` (optional) - Filter by company ID
- `status` (optional) - Filter by status (DRAFT, PENDING_HR_REVIEW, PENDING_CEO_APPROVAL, etc.)
- `month` (optional) - Filter by month (1-12)
- `year` (optional) - Filter by year
- `page` (optional, default: 1) - Page number
- `limit` (optional, default: 20) - Items per page

**Access Control:**
- HR Managers/Officers/Payroll Officers: Can only see their own company's runs
- Executives/Finance: Can see all companies (with optional companyId filter)

**Success Response (200 OK):**
```json
{
  "data": [
    {
      "id": 123,
      "companyId": 1,
      "company": { "id": 1, "name": "ABC Company" },
      "month": 2,
      "year": 2026,
      "status": "PENDING_CEO_APPROVAL",
      "employeeCount": 45,
      "totalNetSalary": 2450000.00,
      "generatedBy": { "id": 5, "name": "Jane HR" },
      "createdAt": "2026-02-25T10:30:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 48,
    "pages": 3
  }
}
```

---

### 3. Get Payroll Run Details

**GET** `/api/payroll/runs/:id`

Get a single payroll run with all employee items and totals.

**Permission Required:** `VIEW_PAYROLL`

**Success Response (200 OK):**
```json
{
  "payrollRun": {
    "id": 123,
    "companyId": 1,
    "month": 2,
    "year": 2026,
    "status": "PENDING_CEO_APPROVAL",
    "employeeCount": 45,
    "totalBasicSalary": 2500000.00,
    "totalGrossSalary": 3200000.00,
    "totalNetSalary": 2450000.00,
    "totalAllowances": 700000.00,
    "totalDeductions": 750000.00,
    "totalEmployerContributions": 450000.00,
    "approvedByCEOAt": null,
    "approvedByFinanceAt": null,
    "rejectionReason": null,
    "csvFilePath": null,
    "bankPaymentReference": null,
    "paidAt": null
  },
  "items": [
    {
      "id": 456,
      "employeeId": 12,
      "employeeName": "John Doe",
      "employeeNumber": "EMP001",
      "position": "Software Engineer",
      "department": "IT",
      "bankName": "KCB",
      "bankAccountNumber": "1234567890",
      "bankAccountName": "John Doe",
      "basicSalary": 100000.00,
      "grossSalary": 130000.00,
      "netSalary": 98500.00,
      "totalAllowances": 30000.00,
      "totalDeductions": 31500.00,
      "employerContributions": 15000.00,
      "workingDaysInPeriod": 22,
      "daysPresent": 20,
      "daysAbsent": 0,
      "unpaidLeaveDays": 2,
      "proratedSalary": 118181.82,
      "status": "PENDING"
    }
  ],
  "totals": {
    "basicSalary": "2500000.00",
    "grossSalary": "3200000.00",
    "netSalary": "2450000.00",
    "allowances": "700000.00",
    "deductions": "750000.00",
    "employerContributions": "450000.00"
  }
}
```

**Error Responses:**
- `401 Unauthorized` - User not authenticated
- `403 Forbidden` - User lacks access to this payroll run
- `404 Not Found` - Payroll run not found
- `500 Internal Server Error`

---

### 4. Update Payroll Item

**PUT** `/api/payroll/runs/:runId/items/:itemId`

Update individual employee payroll item (only in DRAFT status).

**Permission Required:** `INITIATE_PAYROLL`

**Request Body:**
```json
{
  "grossSalary": 135000.00,
  "totalAllowances": 35000.00,
  "notes": "Updated for promotion"
}
```

**Business Rules:**
- Can only edit items when PayrollRun is in DRAFT status
- Automatically recalculates totals after update
- HR Managers can only edit items in their company

**Success Response (200 OK):**
```json
{
  "message": "Payroll item updated successfully",
  "data": {
    "id": 456,
    "grossSalary": 135000.00,
    "netSalary": 102000.00,
    "updatedAt": "2026-02-25T11:00:00Z"
  }
}
```

**Error Responses:**
- `400 Bad Request` - Cannot edit (run not in DRAFT)
- `403 Forbidden` - Access denied to this payroll run
- `404 Not Found` - Payroll item not found

---

## Approval Workflow Endpoints

### 5. Submit for CEO Approval

**POST** `/api/payroll/runs/:id/submit-ceo`

Submit payroll run for CEO/Managing Director approval.

**Permission Required:** `INITIATE_PAYROLL`

**Request Body:**
```json
{
  "comments": "All calculations verified, ready for CEO review"
}
```

**Status Transition:** `DRAFT` or `PENDING_HR_REVIEW` → `PENDING_CEO_APPROVAL`

**Success Response (200 OK):**
```json
{
  "message": "Payroll submitted for CEO approval",
  "data": {
    "id": 123,
    "status": "PENDING_CEO_APPROVAL",
    "updatedAt": "2026-02-25T11:15:00Z"
  }
}
```

**What Happens:**
- Status changed to PENDING_CEO_APPROVAL
- PayrollApproval record created with HR_REVIEW level
- Audit trail captures: submitter, timestamp, IP address, user agent

---

### 6. CEO Approval

**POST** `/api/payroll/runs/:id/approve-ceo`

CEO or Managing Director approves payroll.

**Permission Required:** `APPROVE_PAYROLL_EXECUTIVE`

**Role Validation:** User must have role `ceo` or `managing_director`

**Request Body:**
```json
{
  "comments": "Approved. Looks good."
}
```

**Status Transition:** `PENDING_CEO_APPROVAL` → `PENDING_FINANCE_APPROVAL`

**Success Response (200 OK):**
```json
{
  "message": "Payroll approved by CEO",
  "data": {
    "id": 123,
    "status": "PENDING_FINANCE_APPROVAL",
    "approvedByCEOId": 3,
    "approvedByCEOAt": "2026-02-25T14:30:00Z"
  }
}
```

**What Happens:**
- Status changed to PENDING_FINANCE_APPROVAL
- Sets approvedByCEOId and approvedByCEOAt
- PayrollApproval record created with CEO/MANAGING_DIRECTOR level
- Audit trail captures: approver snapshot, action, timestamp, IP, user agent

**Error Responses:**
- `403 Forbidden` - User role not authorized (must be CEO/MD)
- `400 Bad Request` - Invalid status transition

---

### 7. Finance Approval

**POST** `/api/payroll/runs/:id/approve-finance`

Finance Manager or CFO provides final approval.

**Permission Required:** `APPROVE_PAYROLL_FINANCE`

**Role Validation:** User must have role `finance_manager` or `cfo`

**Request Body:**
```json
{
  "comments": "Final approval granted. Ready for payment."
}
```

**Status Transition:** `PENDING_FINANCE_APPROVAL` → `APPROVED`

**Success Response (200 OK):**
```json
{
  "message": "Payroll approved by Finance",
  "data": {
    "id": 123,
    "status": "APPROVED",
    "approvedByFinanceId": 7,
    "approvedByFinanceAt": "2026-02-25T16:00:00Z"
  }
}
```

**What Happens:**
- Status changed to APPROVED
- Sets approvedByFinanceId and approvedByFinanceAt
- PayrollApproval record created with FINANCE_MANAGER/CFO level
- **Automatically locks payroll run** (prevents further edits)
- All PayrollItems marked as APPROVED
- Audit trail captures: approver snapshot, action, timestamp, IP, user agent

---

### 8. Reject Payroll

**POST** `/api/payroll/runs/:id/reject`

Reject payroll at any approval level.

**Roles Allowed:** CEO, Managing Director, CFO, Finance Manager

**Request Body:**
```json
{
  "reason": "Salary discrepancies found for IT department. Please review."
}
```

**Status Transition:** Any `PENDING_*` → `REJECTED`

**Success Response (200 OK):**
```json
{
  "message": "Payroll rejected",
  "data": {
    "id": 123,
    "status": "REJECTED",
    "rejectionReason": "Salary discrepancies found for IT department. Please review.",
    "updatedAt": "2026-02-25T14:45:00Z"
  }
}
```

**What Happens:**
- Status changed to REJECTED
- Rejection reason stored in PayrollRun
- PayrollApproval record created with REJECTED action
- Payroll run cannot proceed further without recreating

---

### 9. Send Back for Correction

**POST** `/api/payroll/runs/:id/send-back`

Send payroll back to DRAFT for corrections.

**Roles Allowed:** CEO, Managing Director, CFO, Finance Manager

**Request Body:**
```json
{
  "reason": "Please update allowances for new hires"
}
```

**Status Transition:** Any `PENDING_*` → `DRAFT`

**Success Response (200 OK):**
```json
{
  "message": "Payroll sent back for correction",
  "data": {
    "id": 123,
    "status": "DRAFT",
    "rejectionReason": "Please update allowances for new hires",
    "updatedAt": "2026-02-25T15:00:00Z"
  }
}
```

**Difference from Reject:**
- **Send Back:** Returns to DRAFT, allows editing and resubmission
- **Reject:** Permanent rejection, requires new payroll run generation

---

### 10. Get Approval History

**GET** `/api/payroll/runs/:id/approvals`

Get complete audit trail of all approval actions.

**Permission Required:** `VIEW_PAYROLL`

**Success Response (200 OK):**
```json
{
  "data": [
    {
      "id": 1,
      "payrollRunId": 123,
      "approverId": 5,
      "approverName": "Jane HR",
      "approverRole": "hr_manager",
      "approvalLevel": "HR_REVIEW",
      "action": "SUBMITTED",
      "comments": "All calculations verified",
      "ipAddress": "192.168.1.100",
      "userAgent": "Mozilla/5.0...",
      "createdAt": "2026-02-25T11:15:00Z"
    },
    {
      "id": 2,
      "approverId": 3,
      "approverName": "John CEO",
      "approverRole": "ceo",
      "approvalLevel": "CEO",
      "action": "APPROVED",
      "comments": "Approved. Looks good.",
      "ipAddress": "192.168.1.50",
      "createdAt": "2026-02-25T14:30:00Z"
    },
    {
      "id": 3,
      "approverId": 7,
      "approverName": "Sarah CFO",
      "approverRole": "cfo",
      "approvalLevel": "CFO",
      "action": "APPROVED",
      "comments": "Final approval granted",
      "ipAddress": "192.168.1.75",
      "createdAt": "2026-02-25T16:00:00Z"
    }
  ]
}
```

**Audit Trail Fields:**
- **approverName & approverRole:** Snapshot at approval time (preserved even if user changes)
- **approvalLevel:** HR_REVIEW, CEO, MANAGING_DIRECTOR, CFO, FINANCE_MANAGER
- **action:** SUBMITTED, APPROVED, REJECTED, SENT_BACK, CANCELLED
- **ipAddress & userAgent:** Security audit information
- **createdAt:** Exact timestamp of action

---

## Payment Processing Endpoints

### 11. Mark as Processing Payment

**POST** `/api/payroll/runs/:id/process-payment`

Mark payroll as processing payment (CSV generated).

**Permission Required:** `PROCESS_BANK_PAYMENT`

**Request Body:**
```json
{
  "csvFilePath": "/exports/payroll_2026_02_company1.csv"
}
```

**Status Transition:** `APPROVED` → `PROCESSING_PAYMENT`

**Success Response (200 OK):**
```json
{
  "message": "Payroll marked as processing payment",
  "data": {
    "id": 123,
    "status": "PROCESSING_PAYMENT",
    "csvFilePath": "/exports/payroll_2026_02_company1.csv",
    "updatedAt": "2026-02-26T09:00:00Z"
  }
}
```

---

### 12. Mark as Paid

**POST** `/api/payroll/runs/:id/mark-paid`

Mark payroll as fully paid with bank reference.

**Permission Required:** `PROCESS_BANK_PAYMENT`

**Request Body:**
```json
{
  "bankPaymentReference": "KCB-BATCH-20260226-001234"
}
```

**Status Transition:** `PROCESSING_PAYMENT` → `PAID`

**Success Response (200 OK):**
```json
{
  "message": "Payroll marked as paid",
  "data": {
    "id": 123,
    "status": "PAID",
    "bankPaymentReference": "KCB-BATCH-20260226-001234",
    "paidAt": "2026-02-26T10:30:00Z"
  }
}
```

**What Happens:**
- Status changed to PAID
- All PayrollItems marked as PAID
- paidAt timestamp recorded
- Audit trail captures payment confirmation

---

## Administrative Endpoints

### 13. Cancel Payroll Run

**POST** `/api/payroll/runs/:id/cancel`

Cancel an unapproved payroll run.

**Permission Required:** `INITIATE_PAYROLL`

**Request Body:**
```json
{
  "reason": "Generated for wrong month by mistake"
}
```

**Business Rules:**
- Can only cancel runs that are NOT in APPROVED, PROCESSING_PAYMENT, or PAID status
- HR Managers can only cancel runs in their company

**Status Transition:** Any → `CANCELLED`

**Success Response (200 OK):**
```json
{
  "message": "Payroll run cancelled",
  "data": {
    "id": 123,
    "status": "CANCELLED",
    "rejectionReason": "Generated for wrong month by mistake",
    "updatedAt": "2026-02-25T12:00:00Z"
  }
}
```

---

### 14. Delete Payroll Run

**DELETE** `/api/payroll/runs/:id`

Delete a payroll run (DRAFT status only).

**Permission Required:** `INITIATE_PAYROLL`

**Business Rules:**
- Can ONLY delete runs in DRAFT status
- Permanently deletes PayrollRun and all PayrollItems (cascade)
- HR Managers can only delete runs in their company

**Success Response (200 OK):**
```json
{
  "message": "Payroll run deleted successfully"
}
```

**Error Responses:**
- `400 Bad Request` - Can only delete DRAFT runs
- `403 Forbidden` - Access denied
- `404 Not Found` - Payroll run not found

---

## Complete Workflow Example

### Standard Approval Flow

```
1. HR Manager generates payroll
   POST /api/payroll/runs/generate
   → Status: DRAFT

2. HR reviews and edits if needed
   PUT /api/payroll/runs/123/items/456
   → Still DRAFT (can edit multiple times)

3. HR submits for CEO approval
   POST /api/payroll/runs/123/submit-ceo
   → Status: PENDING_CEO_APPROVAL

4. CEO approves
   POST /api/payroll/runs/123/approve-ceo
   → Status: PENDING_FINANCE_APPROVAL

5. Finance Manager approves
   POST /api/payroll/runs/123/approve-finance
   → Status: APPROVED (auto-locked)

6. Finance processes payment
   POST /api/payroll/runs/123/process-payment
   → Status: PROCESSING_PAYMENT

7. Finance confirms payment
   POST /api/payroll/runs/123/mark-paid
   → Status: PAID (final)
```

### Rejection Flow

```
1-4. Same as above

5. Finance rejects (finds error)
   POST /api/payroll/runs/123/reject
   → Status: REJECTED (cannot proceed)

HR must generate new payroll run
```

### Correction Flow

```
1-4. Same as above

5. Finance sends back for correction
   POST /api/payroll/runs/123/send-back
   → Status: DRAFT (unlocked for editing)

6. HR makes corrections
   PUT /api/payroll/runs/123/items/456

7. Resume from step 3 (resubmit)
```

---

## Error Handling

All endpoints follow consistent error response format:

```json
{
  "message": "Human-readable error message"
}
```

**HTTP Status Codes:**
- `200 OK` - Success
- `201 Created` - Resource created successfully
- `400 Bad Request` - Invalid input or business rule violation
- `401 Unauthorized` - Not authenticated
- `403 Forbidden` - Insufficient permissions or access denied
- `404 Not Found` - Resource not found
- `409 Conflict` - Duplicate resource (e.g., payroll already exists for month)
- `500 Internal Server Error` - Server error

**Common Error Scenarios:**
- Missing required fields → 400
- Invalid month/year → 400
- Duplicate payroll run → 409
- Wrong role for approval → 403
- Cannot edit after approval → 400
- Payroll not found → 404

---

## Security Features

### 1. Authentication
- All endpoints require valid JWT token
- Token extracted from `Authorization: Bearer <token>` header

### 2. Authorization
- RBAC permission checks using middleware
- Role-based validation for approval endpoints

### 3. Company Isolation
- HR roles automatically filtered to their company
- Explicit company access verification before operations

### 4. Audit Trail
- Every approval action captures:
  - User ID and snapshot of user details
  - IP address (from `req.ip`)
  - User agent (from request headers)
  - Timestamp (automatic)
  - Comments/reasons

### 5. Data Integrity
- Employee data snapshot at generation time
- Cannot edit after approval (locked)
- Cascade delete only for DRAFT status

---

## Testing Checklist

### Generation & CRUD
- [ ] Generate payroll for company with multiple employees
- [ ] Verify attendance integration (proration for absences)
- [ ] List payroll runs with filters (companyId, status, month, year)
- [ ] Get single payroll run with all items
- [ ] Update payroll item (DRAFT only)
- [ ] Attempt to update after approval (should fail)
- [ ] Delete DRAFT payroll run
- [ ] Attempt to delete approved run (should fail)

### Approval Workflow
- [ ] Submit for CEO approval
- [ ] CEO approves (verify status transition)
- [ ] Finance approves (verify auto-lock)
- [ ] Get approval history (verify all actions recorded)
- [ ] Reject payroll (verify REJECTED status)
- [ ] Send back for correction (verify returns to DRAFT)
- [ ] Attempt approval with wrong role (should fail)

### Payment Processing
- [ ] Mark as processing payment (APPROVED → PROCESSING_PAYMENT)
- [ ] Mark as paid with bank reference
- [ ] Verify all items marked as PAID
- [ ] Verify paidAt timestamp recorded

### Access Control
- [ ] HR Manager: Can only access own company
- [ ] HR Manager: Cannot approve (insufficient permission)
- [ ] CEO: Can approve at executive level
- [ ] Finance Manager: Can approve at finance level
- [ ] Employee: Cannot access any payroll endpoints

### Edge Cases
- [ ] Generate duplicate payroll (same month/year) → 409
- [ ] Submit payroll with wrong status → 400
- [ ] Approve without required role → 403
- [ ] Reject without reason → 400
- [ ] Mark as paid without bank reference → 400

### Audit Trail
- [ ] Verify IP address captured
- [ ] Verify user agent captured
- [ ] Verify approver snapshots preserved
- [ ] Verify timestamps accurate

---

## Next Steps (Phase 2B.3)

1. **CSV Export Service**
   - Create endpoint: `GET /api/payroll/runs/:id/export/csv`
   - Generate bank payment CSV file
   - Format: Employee Name, Bank Name, Account Number, Account Name, Net Salary

2. **Frontend Implementation (Phase 2C)**
   - Payroll dashboard (list all runs)
   - Generate payroll wizard
   - Review & edit interface (DRAFT)
   - CEO approval interface
   - Finance approval interface
   - Approval history timeline
   - Payment processing UI

3. **Notifications (Phase 2D)**
   - Email HR when CEO approves/rejects
   - Email Finance when CEO approves
   - Email HR when Finance approves/rejects
   - Dashboard alerts for pending approvals

4. **Reports & Analytics (Phase 2E)**
   - Monthly payroll summary reports
   - Employee payroll history
   - Deduction summaries
   - Export to Excel
   - Charts and visualizations
