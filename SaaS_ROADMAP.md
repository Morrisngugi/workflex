# WorkPay SaaS Conversion Roadmap

**Last Updated:** March 5, 2026  
**Current Goal:** Convert to Software-as-a-Service with multi-tenancy support  
**Timeline:** ASAP (1-2 weeks MVP)  
**Strategy:** Keep current clients separate; add SaaS tier for new customers  
**Data Model:** Shared database, logical tenant separation (most cost-efficient)

---

## 📊 SaaS Readiness Audit

### ✅ Already Implemented

| Feature | Status | Details |
|---------|--------|---------|
| **Multi-tenancy Foundation** | ✅ Complete | Company entity exists with full structure (logo, contact info, working hours, etc.) |
| **Company Association** | ✅ Complete | All entities linked to Company via `companyId` FK |
| **Row-Level Security (RLS)** | ✅ ~80% | HR routes filter most queries by `companyId` (20+ filters found) |
| **Admin Panel** | ✅ Complete | System Admin role exists with `/admin/companies` endpoints |
| **Authentication** | ✅ Complete | JWT tokens include `companyId` + role-based access |
| **Company Creation** | ✅ Complete | Admin can create companies with automated HR manager setup |
| **Company Validation** | ✅ Complete | Enforces unique name, email, phone, KRA PIN per company |
| **Company Status** | ✅ Complete | `isActive` flag blocks inactive companies from login |
| **Payroll Settings** | ✅ Complete | Per-company tax/deduction configuration (PAYE, NSSF, SHIF, Housing Levy) |
| **Frontend Auth** | ✅ Complete | Login redirects based on role, remembers email, handles account lockout |

### ⚠️ Partially Implemented

| Feature | Status | Details |
|---------|--------|---------|
| **Data Isolation** | ⚠️ 80% | Most queries filter by company, but need to audit: employee, payroll, attendance routes completely |
| **Signup Flow** | ⚠️ Minimal | Only admin can create companies; no public self-service signup |
| **License/Limits** | ❌ Missing | No employee count limits per company |
| **Usage Tracking** | ❌ Missing | No metrics: payslips generated, API calls, active users |
| **Company Settings UI** | ⚠️ Partial | Settings page exists but no subscription/billing section |

### ❌ Not Yet Implemented

| Feature | Status | What's Needed |
|---------|--------|--------------|
| **Subscription Entity** | ❌ Missing | DB table + ORM model |
| **Payment Integration** | ❌ Missing | Stripe/M-Pesa SDK (not in package.json) |
| **Billing Dashboard** | ❌ Missing | Frontend for invoices, plan upgrades, payment history |
| **License Enforcement** | ❌ Missing | Check employee limit before adding users |
| **Usage Metering** | ❌ Missing | Track metrics for billing |
| **Public Signup** | ❌ Missing | `/signup` route without authentication |
| **Trial Logic** | ❌ Missing | 14-day free trial or credit card hold |
| **Webhook Handlers** | ❌ Missing | Payment webhooks (Stripe/M-Pesa) |
| **Audit Logging** | ❌ 5% | Exists but doesn't track who modified what |

---

## 🔐 Critical RLS Coverage Status

### Routes FULLY protected by companyId:
- ✅ `/hr/*` - 20+ endpoints with company filtering
- ✅ `/payroll/*` - All payroll queries filtered
- ✅ `/employees/*` (mostly) - Employee queries filtered
- ✅ `/attendance/*` - Attendance records filtered
- ✅ `/leave*` - Leave requests filtered

### Routes needing audit/fixes:
- ⚠️ Check `/employee/payslips` - verify company isolation
- ⚠️ Check `/admin/companies/*` - ensure system admins can't access other companies' data inappropriately
- ⚠️ Verify image/document uploads don't expose cross-company files

---

## 📋 Priority 1 (Must Have) - Week 1

- [ ] Create `Subscription` entity (companyId, tier, status, nextBillingDate)
- [ ] Create `Payment` entity (companyId, amount, status, timestamp)
- [ ] Audit ALL queries to confirm companyId filtering (especially payroll)
- [ ] Create `/public/signup` endpoint (no auth required)
- [ ] Add Stripe/M-Pesa SDK to backend
- [ ] Create tier limits enforcement (maxEmployees per tier)
- [ ] Add license check before POST `/employees`
- [ ] Implement company-level subscription validation on login

**Effort:** ~21 hours | **Owner:** TBD

---

## 📋 Priority 2 (Should Have) - Week 2

- [ ] Create billing dashboard page (`/dashboard/billing`)
- [ ] Create Stripe/M-Pesa payment webhook handler
- [ ] Add trial expiration logic
- [ ] Add team member management UI
- [ ] Implement upgrade/downgrade flow
- [ ] Create subscription status badge in dashboard
- [ ] Add subscription status check middleware

**Effort:** ~15 hours | **Owner:** TBD

---

## 📋 Priority 3 (Nice to Have) - Later

- [ ] Usage dashboard (payslips generated, API calls, storage)
- [ ] Invoice history & PDF downloads
- [ ] Bulk import from old system
- [ ] Advanced analytics per company
- [ ] Custom branding per tenant
- [ ] White-label options

**Effort:** ~20 hours | **Owner:** TBD

---

## 💰 Pricing Model (TBD)

| Plan | Monthly KES | Employees | Features |
|------|-------------|-----------|----------|
| **Starter** | 2,000 | 10 | Basic payroll, attendance |
| **Pro** | 5,000 | 50 | + Leave mgmt, reports |
| **Enterprise** | Custom | Unlimited | + API, custom fields, support |

**Notes:**
- [ ] Research competitor pricing (Paychex, BambooHR Kenya)
- [ ] Survey existing customers
- [ ] Calculate cost-based pricing
- [ ] Determine trial duration (14 days recommended)

---

## 🚀 Backend Structure

**Current Routes:**
- `/auth` - Login/register (company-aware)
- `/admin` - System admin endpoints (create companies)
- `/hr` - HR manager functions (company-filtered ✅)
- `/employee` - Employee personal data
- `/payroll` - Payroll management
- `/imaging` - File uploads

**Current Dependencies:**
- Express, TypeORM, PostgreSQL
- JWT authentication
- Cloudinary for file uploads
- Nodemailer for emails
- **Missing:** Payment SDK (Stripe/M-Pesa)

---

## 📲 Android App Impact

**Current Play Store version:**
- Hardcoded to one company/server
- No company switcher
- No subscription prompt

**For SaaS Migration:**
- [ ] Add company selection at login
- [ ] Implement in-app billing (Google Play Billing)
- [ ] Graceful handling of expired subscriptions
- [ ] Subscription status indicator
- [ ] Plan upgrade prompts when limits reached

---

## 🔄 Data Migration Plan

**For existing customers moving to SaaS:**
- [ ] Create retention pricing (discounted first 3 months)
- [ ] Automated data migration script
- [ ] Grandfathered pricing option
- [ ] Dedicated onboarding support

---

## 🛡️ Data Isolation Checklist

**Before going live, verify:**
- [ ] Every query: `.where('company.id = :id', { id: tenantId })`
- [ ] Foreign keys don't cross company boundaries
- [ ] Soft deletes include companyId
- [ ] Search/filter endpoints can't access other company data
- [ ] Audit logs track which company modified what
- [ ] API rate limiting per company (not global)
- [ ] No N+1 queries across companies
- [ ] No accidental data leaks in reports/exports
- [ ] Bulk operations check company ownership
- [ ] Middleware enforces tenancy on all routes

---

## 📝 Sign-off / Approval

- **Reviewed By:** 
- **Approved By:** 
- **Implementation Start:** 
- **Expected Launch:** 

---

## 📞 Implementation Notes

Add any progress updates, blockers, or decisions here as you proceed:

### Phase 1 Progress
- [ ] Task 1: 
- [ ] Task 2:
- [ ] Blockers:
- [ ] Next steps:

### Phase 2 Progress
- [ ] Task 1:
- [ ] Task 2:
- [ ] Blockers:
- [ ] Next steps:
