--
-- PostgreSQL database dump
--


-- Dumped from database version 16.15
-- Dumped by pg_dump version 16.15

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: employee_allowance_allowancetype_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.employee_allowance_allowancetype_enum AS ENUM (
    'HOUSE',
    'TRANSPORT',
    'MEDICAL',
    'LEAVE',
    'LUNCH',
    'AIRTIME',
    'RISK',
    'ACTING',
    'HARDSHIP',
    'OVERTIME',
    'COMMUTER',
    'ENTERTAINMENT',
    'UTILITY',
    'FUEL',
    'CAR',
    'TRAVEL',
    'EDUCATION',
    'RESPONSIBILITY',
    'OTHER'
);


--
-- Name: payroll_approval_action_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.payroll_approval_action_enum AS ENUM (
    'SUBMITTED',
    'APPROVED',
    'REJECTED',
    'SENT_BACK',
    'CANCELLED'
);


--
-- Name: payroll_approval_approvallevel_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.payroll_approval_approvallevel_enum AS ENUM (
    'HR_REVIEW',
    'CEO',
    'MANAGING_DIRECTOR',
    'CFO',
    'FINANCE_MANAGER'
);


--
-- Name: payroll_deduction_config_appliedto_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.payroll_deduction_config_appliedto_enum AS ENUM (
    'EMPLOYEE',
    'EMPLOYER',
    'BOTH'
);


--
-- Name: payroll_deduction_config_calculationtype_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.payroll_deduction_config_calculationtype_enum AS ENUM (
    'FIXED',
    'PERCENTAGE',
    'TIERED'
);


--
-- Name: payroll_deduction_config_deductiontype_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.payroll_deduction_config_deductiontype_enum AS ENUM (
    'PAYE',
    'HOUSING_LEVY',
    'SHIF',
    'NSSF'
);


--
-- Name: payroll_item_status_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.payroll_item_status_enum AS ENUM (
    'PENDING',
    'APPROVED',
    'PAID',
    'ON_HOLD'
);


--
-- Name: payroll_run_status_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.payroll_run_status_enum AS ENUM (
    'DRAFT',
    'PENDING_HR_REVIEW',
    'PENDING_CEO_APPROVAL',
    'PENDING_FINANCE_APPROVAL',
    'APPROVED',
    'PROCESSING_PAYMENT',
    'PAID',
    'REJECTED',
    'CANCELLED'
);


--
-- Name: payslip_status_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.payslip_status_enum AS ENUM (
    'DRAFT',
    'PROCESSED',
    'PAID'
);


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: attendance_notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.attendance_notifications (
    id integer NOT NULL,
    "userId" integer NOT NULL,
    "attendanceRecordId" integer,
    "notificationType" character varying NOT NULL,
    "emailSent" boolean,
    "sentAt" timestamp without time zone DEFAULT now() NOT NULL,
    "minutesLate" integer
);


--
-- Name: attendance_notifications_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.attendance_notifications_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: attendance_notifications_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.attendance_notifications_id_seq OWNED BY public.attendance_notifications.id;


--
-- Name: attendance_record; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.attendance_record (
    id integer NOT NULL,
    timestamp_in timestamp without time zone NOT NULL,
    timestamp_out timestamp without time zone,
    lat_in double precision,
    long_in double precision,
    "shiftStart" character varying,
    "shiftEnd" character varying,
    status character varying DEFAULT 'present'::character varying NOT NULL,
    hourslateorearly double precision,
    hoursworked double precision,
    shift_category_id integer,
    work_shift_id integer,
    shift_category_name character varying(100),
    work_shift_name character varying(100),
    shift_is_flexible boolean,
    shift_grace_period_minutes integer,
    attendance_business_date date,
    late_minutes integer,
    early_departure_minutes integer,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "userId" integer
);


--
-- Name: attendance_record_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.attendance_record_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: attendance_record_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.attendance_record_id_seq OWNED BY public.attendance_record.id;


--
-- Name: company; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.company (
    id integer NOT NULL,
    name character varying NOT NULL,
    "kraPin" character varying,
    email character varying,
    phone character varying,
    address character varying,
    city character varying,
    "postalCode" character varying,
    "registrationNumber" character varying,
    industry character varying,
    website character varying,
    "businessType" character varying,
    "incorporationDate" timestamp without time zone,
    "numberOfEmployees" integer,
    logo character varying,
    "isActive" boolean DEFAULT true NOT NULL,
    "workingDays" text DEFAULT 'Monday,Tuesday,Wednesday,Thursday,Friday'::text NOT NULL,
    "workingHours" text,
    "clockOutTime" character varying DEFAULT '17:00'::character varying NOT NULL,
    "clockInTime" character varying DEFAULT '08:00'::character varying NOT NULL,
    "clockInLocations" text,
    "isDeleted" boolean DEFAULT false NOT NULL,
    "deletedAt" timestamp without time zone,
    "deletedBy" integer,
    "monthlyPayrollBudget" numeric(12,2) DEFAULT '500000'::numeric,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: company_backup; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.company_backup (
    id integer NOT NULL,
    "companyId" integer NOT NULL,
    "companyName" character varying,
    "sqlDump" text,
    size integer,
    "backupType" character varying DEFAULT 'manual'::character varying NOT NULL,
    description character varying,
    "isCompressed" boolean DEFAULT false NOT NULL,
    "createdByUserId" integer,
    "isRestored" boolean DEFAULT false NOT NULL,
    "restoredAt" timestamp without time zone,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: company_backup_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.company_backup_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: company_backup_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.company_backup_id_seq OWNED BY public.company_backup.id;


--
-- Name: company_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.company_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: company_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.company_id_seq OWNED BY public.company.id;


--
-- Name: deduction_tier; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.deduction_tier (
    id integer NOT NULL,
    "deductionConfigId" integer NOT NULL,
    "tierName" character varying NOT NULL,
    "minAmount" numeric(10,2) NOT NULL,
    "maxAmount" numeric(10,2),
    rate numeric(5,2),
    "fixedAmount" numeric(10,2),
    "order" integer DEFAULT 0 NOT NULL,
    "isActive" boolean DEFAULT true NOT NULL
);


--
-- Name: deduction_tier_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.deduction_tier_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: deduction_tier_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.deduction_tier_id_seq OWNED BY public.deduction_tier.id;


--
-- Name: department; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.department (
    id integer NOT NULL,
    name character varying NOT NULL,
    description character varying,
    manager character varying,
    budget numeric(12,2),
    "companyId" integer NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: department_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.department_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: department_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.department_id_seq OWNED BY public.department.id;


--
-- Name: document; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.document (
    id integer NOT NULL,
    filename character varying NOT NULL,
    url character varying NOT NULL,
    "uploadedAt" timestamp without time zone DEFAULT now() NOT NULL,
    "uploadedById" integer
);


--
-- Name: document_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.document_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: document_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.document_id_seq OWNED BY public.document.id;


--
-- Name: employee_allowance; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee_allowance (
    id integer NOT NULL,
    "employeeId" integer NOT NULL,
    "companyId" integer NOT NULL,
    "allowanceType" public.employee_allowance_allowancetype_enum NOT NULL,
    "customAllowanceName" character varying(255),
    amount numeric(10,2) NOT NULL,
    "isActive" boolean DEFAULT true NOT NULL,
    description text,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: employee_allowance_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.employee_allowance_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: employee_allowance_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.employee_allowance_id_seq OWNED BY public.employee_allowance.id;


--
-- Name: employee_salary_structure; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee_salary_structure (
    id integer NOT NULL,
    "employeeId" integer NOT NULL,
    "companyId" integer NOT NULL,
    "basicSalary" numeric(10,2) NOT NULL,
    "grossSalary" numeric(10,2) NOT NULL,
    "netSalary" numeric(10,2) NOT NULL,
    "salaryType" character varying(10) NOT NULL,
    "totalAllowances" numeric(10,2) DEFAULT '0'::numeric NOT NULL,
    "allowanceBreakdown" json,
    "totalDeductions" numeric(10,2) DEFAULT '0'::numeric NOT NULL,
    "deductionBreakdown" json,
    "effectiveFrom" date,
    "isActive" boolean DEFAULT true NOT NULL,
    notes text,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: employee_salary_structure_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.employee_salary_structure_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: employee_salary_structure_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.employee_salary_structure_id_seq OWNED BY public.employee_salary_structure.id;


--
-- Name: employee_shift_assignment_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee_shift_assignment_history (
    id integer NOT NULL,
    company_id integer NOT NULL,
    employee_id integer NOT NULL,
    previous_category_id integer,
    previous_category_name character varying(100),
    new_category_id integer NOT NULL,
    new_category_name character varying(100) NOT NULL,
    actor_user_id integer NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: employee_shift_assignment_history_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.employee_shift_assignment_history_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: employee_shift_assignment_history_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.employee_shift_assignment_history_id_seq OWNED BY public.employee_shift_assignment_history.id;


--
-- Name: holiday; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.holiday (
    id integer NOT NULL,
    name character varying NOT NULL,
    date character varying NOT NULL,
    "isRecurring" boolean DEFAULT false NOT NULL,
    "isDefault" boolean DEFAULT false NOT NULL,
    "companyId" integer,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: holiday_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.holiday_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: holiday_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.holiday_id_seq OWNED BY public.holiday.id;


--
-- Name: leave_policy; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.leave_policy (
    id integer NOT NULL,
    "companyId" integer NOT NULL,
    "leaveType" character varying NOT NULL,
    "daysPerYear" integer NOT NULL,
    description character varying,
    "isActive" boolean DEFAULT true NOT NULL,
    "accrualPeriod" character varying DEFAULT 'calendar_year'::character varying NOT NULL,
    "isCarryoverAllowed" boolean DEFAULT false NOT NULL,
    "maxCarryoverDays" integer DEFAULT 0 NOT NULL,
    "requiresApproval" boolean DEFAULT false NOT NULL,
    "canRequestPartial" boolean DEFAULT false NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: leave_policy_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.leave_policy_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: leave_policy_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.leave_policy_id_seq OWNED BY public.leave_policy.id;


--
-- Name: leave_request; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.leave_request (
    id integer NOT NULL,
    type character varying NOT NULL,
    start_date timestamp without time zone NOT NULL,
    end_date timestamp without time zone NOT NULL,
    status character varying DEFAULT 'Pending'::character varying NOT NULL,
    reason character varying,
    "approvedDays" integer,
    "approvalReason" character varying,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "employeeId" integer
);


--
-- Name: leave_request_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.leave_request_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: leave_request_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.leave_request_id_seq OWNED BY public.leave_request.id;


--
-- Name: notification; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notification (
    id integer NOT NULL,
    title character varying NOT NULL,
    message character varying NOT NULL,
    type character varying DEFAULT 'info'::character varying NOT NULL,
    "isRead" boolean DEFAULT false NOT NULL,
    "userId" integer NOT NULL,
    "relatedId" integer,
    "relatedType" character varying,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: notification_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.notification_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: notification_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.notification_id_seq OWNED BY public.notification.id;


--
-- Name: password_reset_token; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.password_reset_token (
    id uuid NOT NULL,
    "userId" integer NOT NULL,
    "tokenHash" character varying(64) NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "expiresAt" timestamp with time zone NOT NULL,
    "consumedAt" timestamp with time zone,
    "invalidatedAt" timestamp with time zone
);


--
-- Name: payroll_approval; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payroll_approval (
    id integer NOT NULL,
    "payrollRunId" integer NOT NULL,
    "approverId" integer NOT NULL,
    "approverName" character varying NOT NULL,
    "approverRole" character varying NOT NULL,
    "approvalLevel" public.payroll_approval_approvallevel_enum NOT NULL,
    action public.payroll_approval_action_enum NOT NULL,
    comments text,
    "rejectionReason" text,
    "ipAddress" character varying,
    "userAgent" character varying,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: payroll_approval_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.payroll_approval_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: payroll_approval_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.payroll_approval_id_seq OWNED BY public.payroll_approval.id;


--
-- Name: payroll_deduction_config; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payroll_deduction_config (
    id integer NOT NULL,
    "deductionType" public.payroll_deduction_config_deductiontype_enum NOT NULL,
    name character varying NOT NULL,
    description text,
    "calculationType" public.payroll_deduction_config_calculationtype_enum NOT NULL,
    "appliedTo" public.payroll_deduction_config_appliedto_enum NOT NULL,
    rate numeric(5,2),
    "fixedAmount" numeric(10,2),
    "maximumDeduction" numeric(10,2),
    "isActive" boolean DEFAULT true NOT NULL,
    "remittedTo" character varying,
    "remittanceDeadline" character varying,
    "companyId" integer,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: payroll_deduction_config_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.payroll_deduction_config_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: payroll_deduction_config_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.payroll_deduction_config_id_seq OWNED BY public.payroll_deduction_config.id;


--
-- Name: payroll_item; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payroll_item (
    id integer NOT NULL,
    "payrollRunId" integer NOT NULL,
    "employeeId" integer NOT NULL,
    "companyId" integer NOT NULL,
    "employeeName" character varying NOT NULL,
    "employeeNumber" character varying,
    "position" character varying,
    department character varying,
    "bankName" character varying,
    "bankAccountNumber" character varying,
    "bankAccountName" character varying,
    "basicSalary" numeric(12,2) NOT NULL,
    "grossSalary" numeric(12,2) NOT NULL,
    "netSalary" numeric(12,2) NOT NULL,
    "totalAllowances" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "allowanceBreakdown" json,
    "totalDeductions" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "deductionBreakdown" json,
    "employerContributions" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "workingDaysInPeriod" integer DEFAULT 0 NOT NULL,
    "daysPresent" integer DEFAULT 0 NOT NULL,
    "daysAbsent" integer DEFAULT 0 NOT NULL,
    "unpaidLeaveDays" numeric(5,2) DEFAULT '0'::numeric NOT NULL,
    "proratedSalary" numeric(12,2),
    "loanDeductions" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "advanceDeductions" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "otherDeductions" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "otherDeductionsDescription" text,
    status public.payroll_item_status_enum DEFAULT 'PENDING'::public.payroll_item_status_enum NOT NULL,
    notes text,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: payroll_item_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.payroll_item_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: payroll_item_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.payroll_item_id_seq OWNED BY public.payroll_item.id;


--
-- Name: payroll_run; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payroll_run (
    id integer NOT NULL,
    "companyId" integer NOT NULL,
    "payrollMonth" integer NOT NULL,
    "payrollYear" integer NOT NULL,
    "payPeriodStart" date NOT NULL,
    "payPeriodEnd" date NOT NULL,
    status public.payroll_run_status_enum DEFAULT 'DRAFT'::public.payroll_run_status_enum NOT NULL,
    "generatedById" integer NOT NULL,
    "approvedByCEOId" integer,
    "approvedByCEOAt" timestamp without time zone,
    "approvedByFinanceId" integer,
    "approvedByFinanceAt" timestamp without time zone,
    "totalBasicSalary" numeric(15,2) DEFAULT '0'::numeric NOT NULL,
    "totalGross" numeric(15,2) DEFAULT '0'::numeric NOT NULL,
    "totalNet" numeric(15,2) DEFAULT '0'::numeric NOT NULL,
    "totalAllowances" numeric(15,2) DEFAULT '0'::numeric NOT NULL,
    "totalDeductions" numeric(15,2) DEFAULT '0'::numeric NOT NULL,
    "totalEmployerContributions" numeric(15,2) DEFAULT '0'::numeric NOT NULL,
    "employeeCount" integer DEFAULT 0 NOT NULL,
    "csvFilePath" character varying,
    "bankPaymentReference" character varying,
    "paidAt" timestamp without time zone,
    currency character varying DEFAULT 'KES'::character varying NOT NULL,
    notes text,
    "rejectionReason" text,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: payroll_run_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.payroll_run_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: payroll_run_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.payroll_run_id_seq OWNED BY public.payroll_run.id;


--
-- Name: payroll_setting; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payroll_setting (
    id integer NOT NULL,
    "companyId" integer NOT NULL,
    "payPeriod" character varying DEFAULT 'MONTHLY'::character varying NOT NULL,
    "payDay" integer DEFAULT 25 NOT NULL,
    currency character varying DEFAULT 'KES'::character varying NOT NULL,
    "taxYearStart" character varying DEFAULT '01-01'::character varying NOT NULL,
    "payePersonalRelief" numeric(10,2) DEFAULT '2400'::numeric NOT NULL,
    "payeInsuranceReliefRate" numeric(5,2) DEFAULT '15'::numeric NOT NULL,
    "payeInsuranceReliefCap" numeric(10,2) DEFAULT '5000'::numeric NOT NULL,
    "nssfLowerEarningsLimit" numeric(10,2) DEFAULT '7000'::numeric NOT NULL,
    "nssfUpperEarningsLimit" numeric(10,2) DEFAULT '72000'::numeric NOT NULL,
    "nssfEmployeeRate" numeric(5,2) DEFAULT '6'::numeric NOT NULL,
    "nssfEmployerRate" numeric(5,2) DEFAULT '6'::numeric NOT NULL,
    "nssfMaxEmployeeDeduction" numeric(10,2) DEFAULT '4320'::numeric NOT NULL,
    "nssfMaxEmployerDeduction" numeric(10,2) DEFAULT '4320'::numeric NOT NULL,
    "shifRate" numeric(5,2) DEFAULT 2.75 NOT NULL,
    "housingLevyEmployeeRate" numeric(5,2) DEFAULT 1.5 NOT NULL,
    "housingLevyEmployerRate" numeric(5,2) DEFAULT 1.5 NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: payroll_setting_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.payroll_setting_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: payroll_setting_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.payroll_setting_id_seq OWNED BY public.payroll_setting.id;


--
-- Name: payslip; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payslip (
    id integer NOT NULL,
    "employeeId" integer NOT NULL,
    "companyId" integer NOT NULL,
    "payrollRunId" integer,
    "payPeriodStart" timestamp without time zone NOT NULL,
    "payPeriodEnd" timestamp without time zone NOT NULL,
    "basicSalary" numeric(12,2),
    "grossSalary" numeric(12,2) NOT NULL,
    allowances json,
    "totalAllowances" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    deductions json NOT NULL,
    "totalDeductions" numeric(12,2) NOT NULL,
    "netSalary" numeric(12,2) NOT NULL,
    "employerContributions" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    status public.payslip_status_enum DEFAULT 'PROCESSED'::public.payslip_status_enum NOT NULL,
    "pdfPath" character varying,
    "pdfPassword" character varying,
    notes character varying,
    "processedById" integer NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: payslip_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.payslip_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: payslip_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.payslip_id_seq OWNED BY public.payslip.id;


--
-- Name: refresh_token; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.refresh_token (
    id uuid NOT NULL,
    "sessionId" uuid NOT NULL,
    "tokenHash" character varying(64) NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "expiresAt" timestamp with time zone NOT NULL,
    "consumedAt" timestamp with time zone,
    "revokedAt" timestamp with time zone
);


--
-- Name: shift_categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shift_categories (
    id integer NOT NULL,
    company_id integer NOT NULL,
    name character varying(100) NOT NULL,
    description text,
    is_active boolean DEFAULT true NOT NULL,
    created_by integer,
    updated_by integer,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: shift_categories_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.shift_categories_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: shift_categories_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.shift_categories_id_seq OWNED BY public.shift_categories.id;


--
-- Name: user; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."user" (
    id integer NOT NULL,
    email character varying NOT NULL,
    password character varying NOT NULL,
    role character varying DEFAULT 'employee'::character varying NOT NULL,
    name character varying,
    "employeeNumber" character varying,
    phone character varying,
    "profileImageUrl" character varying,
    "nationalId" character varying,
    "kraPin" character varying,
    "nssfNumber" character varying,
    "nhifNumber" character varying,
    "bankAccountNumber" character varying,
    "bankAccountName" character varying,
    "bankName" character varying,
    "bankBranchCode" character varying,
    "position" character varying,
    designation character varying,
    "dateOfJoining" timestamp without time zone,
    "basicSalary" numeric(10,2),
    "grossSalary" numeric(10,2),
    "netSalary" numeric(10,2),
    "salaryType" character varying,
    "isTemporaryPassword" boolean DEFAULT true NOT NULL,
    "requirePasswordChange" boolean DEFAULT true NOT NULL,
    "forcePasswordChange" boolean DEFAULT false NOT NULL,
    "annualLeaveBalance" integer DEFAULT 21 NOT NULL,
    "annualLeaveTaken" integer DEFAULT 0 NOT NULL,
    "sickLeaveBalance" integer DEFAULT 7 NOT NULL,
    "sickLeaveTaken" integer DEFAULT 0 NOT NULL,
    "companyId" integer,
    "shiftCategoryId" integer,
    "departmentId" integer,
    "isActive" boolean DEFAULT true NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: user_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.user_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: user_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.user_id_seq OWNED BY public."user".id;


--
-- Name: user_session; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_session (
    id uuid NOT NULL,
    "userId" integer NOT NULL,
    "companyId" integer,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "expiresAt" timestamp with time zone NOT NULL,
    "revokedAt" timestamp with time zone
);


--
-- Name: work_shifts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.work_shifts (
    id integer NOT NULL,
    category_id integer NOT NULL,
    name character varying(100) NOT NULL,
    start_time character varying(5),
    end_time character varying(5),
    is_flexible boolean DEFAULT false NOT NULL,
    grace_period_minutes integer DEFAULT 10 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_by integer,
    updated_by integer,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: work_shifts_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.work_shifts_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: work_shifts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.work_shifts_id_seq OWNED BY public.work_shifts.id;


--
-- Name: attendance_notifications id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_notifications ALTER COLUMN id SET DEFAULT nextval('public.attendance_notifications_id_seq'::regclass);


--
-- Name: attendance_record id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_record ALTER COLUMN id SET DEFAULT nextval('public.attendance_record_id_seq'::regclass);


--
-- Name: company id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company ALTER COLUMN id SET DEFAULT nextval('public.company_id_seq'::regclass);


--
-- Name: company_backup id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_backup ALTER COLUMN id SET DEFAULT nextval('public.company_backup_id_seq'::regclass);


--
-- Name: deduction_tier id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deduction_tier ALTER COLUMN id SET DEFAULT nextval('public.deduction_tier_id_seq'::regclass);


--
-- Name: department id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.department ALTER COLUMN id SET DEFAULT nextval('public.department_id_seq'::regclass);


--
-- Name: document id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document ALTER COLUMN id SET DEFAULT nextval('public.document_id_seq'::regclass);


--
-- Name: employee_allowance id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_allowance ALTER COLUMN id SET DEFAULT nextval('public.employee_allowance_id_seq'::regclass);


--
-- Name: employee_salary_structure id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_salary_structure ALTER COLUMN id SET DEFAULT nextval('public.employee_salary_structure_id_seq'::regclass);


--
-- Name: employee_shift_assignment_history id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_shift_assignment_history ALTER COLUMN id SET DEFAULT nextval('public.employee_shift_assignment_history_id_seq'::regclass);


--
-- Name: holiday id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.holiday ALTER COLUMN id SET DEFAULT nextval('public.holiday_id_seq'::regclass);


--
-- Name: leave_policy id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leave_policy ALTER COLUMN id SET DEFAULT nextval('public.leave_policy_id_seq'::regclass);


--
-- Name: leave_request id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leave_request ALTER COLUMN id SET DEFAULT nextval('public.leave_request_id_seq'::regclass);


--
-- Name: notification id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification ALTER COLUMN id SET DEFAULT nextval('public.notification_id_seq'::regclass);


--
-- Name: payroll_approval id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_approval ALTER COLUMN id SET DEFAULT nextval('public.payroll_approval_id_seq'::regclass);


--
-- Name: payroll_deduction_config id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_deduction_config ALTER COLUMN id SET DEFAULT nextval('public.payroll_deduction_config_id_seq'::regclass);


--
-- Name: payroll_item id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_item ALTER COLUMN id SET DEFAULT nextval('public.payroll_item_id_seq'::regclass);


--
-- Name: payroll_run id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_run ALTER COLUMN id SET DEFAULT nextval('public.payroll_run_id_seq'::regclass);


--
-- Name: payroll_setting id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_setting ALTER COLUMN id SET DEFAULT nextval('public.payroll_setting_id_seq'::regclass);


--
-- Name: payslip id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payslip ALTER COLUMN id SET DEFAULT nextval('public.payslip_id_seq'::regclass);


--
-- Name: shift_categories id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shift_categories ALTER COLUMN id SET DEFAULT nextval('public.shift_categories_id_seq'::regclass);


--
-- Name: user id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."user" ALTER COLUMN id SET DEFAULT nextval('public.user_id_seq'::regclass);


--
-- Name: work_shifts id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.work_shifts ALTER COLUMN id SET DEFAULT nextval('public.work_shifts_id_seq'::regclass);


--
-- Name: company PK_056f7854a7afdba7cbd6d45fc20; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company
    ADD CONSTRAINT "PK_056f7854a7afdba7cbd6d45fc20" PRIMARY KEY (id);


--
-- Name: deduction_tier PK_0f4e4536bace6e75f80bd30319e; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deduction_tier
    ADD CONSTRAINT "PK_0f4e4536bace6e75f80bd30319e" PRIMARY KEY (id);


--
-- Name: payroll_run PK_12ecdd28188d0d7b14895be861a; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_run
    ADD CONSTRAINT "PK_12ecdd28188d0d7b14895be861a" PRIMARY KEY (id);


--
-- Name: payroll_setting PK_14882c1d3c0571298a18a8c0acb; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_setting
    ADD CONSTRAINT "PK_14882c1d3c0571298a18a8c0acb" PRIMARY KEY (id);


--
-- Name: employee_allowance PK_16dffd94050fc32d8463e0a7604; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_allowance
    ADD CONSTRAINT "PK_16dffd94050fc32d8463e0a7604" PRIMARY KEY (id);


--
-- Name: attendance_notifications PK_262b6f6a6614a6046b1bb88e9a1; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_notifications
    ADD CONSTRAINT "PK_262b6f6a6614a6046b1bb88e9a1" PRIMARY KEY (id);


--
-- Name: payslip PK_2945d796bbfe386e3e1bd04d13d; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payslip
    ADD CONSTRAINT "PK_2945d796bbfe386e3e1bd04d13d" PRIMARY KEY (id);


--
-- Name: work_shifts PK_30826a4f3460a48369193453043; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.work_shifts
    ADD CONSTRAINT "PK_30826a4f3460a48369193453043" PRIMARY KEY (id);


--
-- Name: employee_shift_assignment_history PK_332507b25ab698be0e1b3e3e764; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_shift_assignment_history
    ADD CONSTRAINT "PK_332507b25ab698be0e1b3e3e764" PRIMARY KEY (id);


--
-- Name: holiday PK_3e7492c25f80418a7aad0aec053; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.holiday
    ADD CONSTRAINT "PK_3e7492c25f80418a7aad0aec053" PRIMARY KEY (id);


--
-- Name: payroll_deduction_config PK_4cf03f9689cb190da4afe8bec94; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_deduction_config
    ADD CONSTRAINT "PK_4cf03f9689cb190da4afe8bec94" PRIMARY KEY (id);


--
-- Name: leave_request PK_6f6ed3822203a4e10a5753368db; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leave_request
    ADD CONSTRAINT "PK_6f6ed3822203a4e10a5753368db" PRIMARY KEY (id);


--
-- Name: notification PK_705b6c7cdf9b2c2ff7ac7872cb7; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification
    ADD CONSTRAINT "PK_705b6c7cdf9b2c2ff7ac7872cb7" PRIMARY KEY (id);


--
-- Name: password_reset_token PK_838af121380dfe3a6330e04f5bb; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_reset_token
    ADD CONSTRAINT "PK_838af121380dfe3a6330e04f5bb" PRIMARY KEY (id);


--
-- Name: company_backup PK_969398fe4cde632148e10193e38; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_backup
    ADD CONSTRAINT "PK_969398fe4cde632148e10193e38" PRIMARY KEY (id);


--
-- Name: department PK_9a2213262c1593bffb581e382f5; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.department
    ADD CONSTRAINT "PK_9a2213262c1593bffb581e382f5" PRIMARY KEY (id);


--
-- Name: leave_policy PK_9d7812f2a0669f44dcf8ef62c20; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leave_policy
    ADD CONSTRAINT "PK_9d7812f2a0669f44dcf8ef62c20" PRIMARY KEY (id);


--
-- Name: user_session PK_adf3b49590842ac3cf54cac451a; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_session
    ADD CONSTRAINT "PK_adf3b49590842ac3cf54cac451a" PRIMARY KEY (id);


--
-- Name: payroll_item PK_ae8b88eba40683e8751fedbfec8; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_item
    ADD CONSTRAINT "PK_ae8b88eba40683e8751fedbfec8" PRIMARY KEY (id);


--
-- Name: refresh_token PK_b575dd3c21fb0831013c909e7fe; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refresh_token
    ADD CONSTRAINT "PK_b575dd3c21fb0831013c909e7fe" PRIMARY KEY (id);


--
-- Name: payroll_approval PK_bfdd18a113e85d46e5373829450; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_approval
    ADD CONSTRAINT "PK_bfdd18a113e85d46e5373829450" PRIMARY KEY (id);


--
-- Name: attendance_record PK_c23131acc63826e373019447965; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_record
    ADD CONSTRAINT "PK_c23131acc63826e373019447965" PRIMARY KEY (id);


--
-- Name: user PK_cace4a159ff9f2512dd42373760; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT "PK_cace4a159ff9f2512dd42373760" PRIMARY KEY (id);


--
-- Name: document PK_e57d3357f83f3cdc0acffc3d777; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document
    ADD CONSTRAINT "PK_e57d3357f83f3cdc0acffc3d777" PRIMARY KEY (id);


--
-- Name: employee_salary_structure PK_ec6b45ae7899e0ad2f142763888; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_salary_structure
    ADD CONSTRAINT "PK_ec6b45ae7899e0ad2f142763888" PRIMARY KEY (id);


--
-- Name: shift_categories PK_fcf7c83fa3d06bee77ca6b82093; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shift_categories
    ADD CONSTRAINT "PK_fcf7c83fa3d06bee77ca6b82093" PRIMARY KEY (id);


--
-- Name: refresh_token UQ_204f27bcee2b705b8230beaf414; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refresh_token
    ADD CONSTRAINT "UQ_204f27bcee2b705b8230beaf414" UNIQUE ("tokenHash");


--
-- Name: password_reset_token UQ_324e592c57094c9dcfa00ddf919; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_reset_token
    ADD CONSTRAINT "UQ_324e592c57094c9dcfa00ddf919" UNIQUE ("tokenHash");


--
-- Name: user UQ_34de8d816758be8c11f6332a6e7; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT "UQ_34de8d816758be8c11f6332a6e7" UNIQUE ("employeeNumber");


--
-- Name: user UQ_591885ad24a975062b8ce3230bc; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT "UQ_591885ad24a975062b8ce3230bc" UNIQUE (email, "companyId");


--
-- Name: company UQ_8d78d49598c6e62f8036529451a; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company
    ADD CONSTRAINT "UQ_8d78d49598c6e62f8036529451a" UNIQUE ("kraPin");


--
-- Name: company UQ_a76c5cd486f7779bd9c319afd27; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company
    ADD CONSTRAINT "UQ_a76c5cd486f7779bd9c319afd27" UNIQUE (name);


--
-- Name: company UQ_b0fc567cf51b1cf717a9e8046a1; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company
    ADD CONSTRAINT "UQ_b0fc567cf51b1cf717a9e8046a1" UNIQUE (email);


--
-- Name: company UQ_e53ef0697f9d5d933fa075be1c3; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company
    ADD CONSTRAINT "UQ_e53ef0697f9d5d933fa075be1c3" UNIQUE (phone);


--
-- Name: payroll_run uq_payroll_run_company_period; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_run
    ADD CONSTRAINT uq_payroll_run_company_period UNIQUE ("companyId", "payrollMonth", "payrollYear");


--
-- Name: shift_categories uq_shift_categories_company_name; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shift_categories
    ADD CONSTRAINT uq_shift_categories_company_name UNIQUE (company_id, name);


--
-- Name: work_shifts uq_work_shifts_category_name; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.work_shifts
    ADD CONSTRAINT uq_work_shifts_category_name UNIQUE (category_id, name);


--
-- Name: payroll_item FK_006bb4062eba9c816ab947df5d4; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_item
    ADD CONSTRAINT "FK_006bb4062eba9c816ab947df5d4" FOREIGN KEY ("employeeId") REFERENCES public."user"(id);


--
-- Name: leave_request FK_03889549dbbc56e2a9f5ce107a0; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leave_request
    ADD CONSTRAINT "FK_03889549dbbc56e2a9f5ce107a0" FOREIGN KEY ("employeeId") REFERENCES public."user"(id);


--
-- Name: attendance_record FK_09f6fab4b949f7a6c14e35bc983; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_record
    ADD CONSTRAINT "FK_09f6fab4b949f7a6c14e35bc983" FOREIGN KEY ("userId") REFERENCES public."user"(id);


--
-- Name: payroll_deduction_config FK_18d0a12bfd921aec928e43d5935; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_deduction_config
    ADD CONSTRAINT "FK_18d0a12bfd921aec928e43d5935" FOREIGN KEY ("companyId") REFERENCES public.company(id);


--
-- Name: department FK_1c9f0159b4ae69008bd356bb1ce; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.department
    ADD CONSTRAINT "FK_1c9f0159b4ae69008bd356bb1ce" FOREIGN KEY ("companyId") REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: notification FK_1ced25315eb974b73391fb1c81b; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification
    ADD CONSTRAINT "FK_1ced25315eb974b73391fb1c81b" FOREIGN KEY ("userId") REFERENCES public."user"(id);


--
-- Name: payslip FK_34376a375d82b207a19ca511016; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payslip
    ADD CONSTRAINT "FK_34376a375d82b207a19ca511016" FOREIGN KEY ("companyId") REFERENCES public.company(id);


--
-- Name: employee_shift_assignment_history FK_3b643131c4a33698d93539e1723; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_shift_assignment_history
    ADD CONSTRAINT "FK_3b643131c4a33698d93539e1723" FOREIGN KEY (employee_id) REFERENCES public."user"(id) ON DELETE RESTRICT;


--
-- Name: user FK_3d6915a33798152a079997cad28; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT "FK_3d6915a33798152a079997cad28" FOREIGN KEY ("departmentId") REFERENCES public.department(id);


--
-- Name: payroll_approval FK_4e45d9eaf0a425cfc4cc5eee46a; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_approval
    ADD CONSTRAINT "FK_4e45d9eaf0a425cfc4cc5eee46a" FOREIGN KEY ("payrollRunId") REFERENCES public.payroll_run(id) ON DELETE CASCADE;


--
-- Name: refresh_token FK_4f310b2b1f45ec02710a7193611; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refresh_token
    ADD CONSTRAINT "FK_4f310b2b1f45ec02710a7193611" FOREIGN KEY ("sessionId") REFERENCES public.user_session(id) ON DELETE CASCADE;


--
-- Name: leave_policy FK_5efb82d4a43f28f2b7dd81e85c8; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leave_policy
    ADD CONSTRAINT "FK_5efb82d4a43f28f2b7dd81e85c8" FOREIGN KEY ("companyId") REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: employee_salary_structure FK_6420cf53022a3e5ff4ecbb8da39; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_salary_structure
    ADD CONSTRAINT "FK_6420cf53022a3e5ff4ecbb8da39" FOREIGN KEY ("employeeId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: payroll_run FK_6f5ecf927dce50dcf534439d4b5; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_run
    ADD CONSTRAINT "FK_6f5ecf927dce50dcf534439d4b5" FOREIGN KEY ("approvedByCEOId") REFERENCES public."user"(id);


--
-- Name: holiday FK_748ae666dc0ba83fe975ff4c278; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.holiday
    ADD CONSTRAINT "FK_748ae666dc0ba83fe975ff4c278" FOREIGN KEY ("companyId") REFERENCES public.company(id);


--
-- Name: user FK_80bfd73f13fb9f2d1c5da2c7b72; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT "FK_80bfd73f13fb9f2d1c5da2c7b72" FOREIGN KEY ("shiftCategoryId") REFERENCES public.shift_categories(id) ON DELETE RESTRICT;


--
-- Name: payslip FK_8126ac37fc572786f0ad82bcbff; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payslip
    ADD CONSTRAINT "FK_8126ac37fc572786f0ad82bcbff" FOREIGN KEY ("payrollRunId") REFERENCES public.payroll_run(id);


--
-- Name: payroll_setting FK_85ec1bc21dfce89b4e6052bb32d; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_setting
    ADD CONSTRAINT "FK_85ec1bc21dfce89b4e6052bb32d" FOREIGN KEY ("companyId") REFERENCES public.company(id);


--
-- Name: user FK_86586021a26d1180b0968f98502; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT "FK_86586021a26d1180b0968f98502" FOREIGN KEY ("companyId") REFERENCES public.company(id);


--
-- Name: attendance_notifications FK_9467ab1059b726f127d351c52a1; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance_notifications
    ADD CONSTRAINT "FK_9467ab1059b726f127d351c52a1" FOREIGN KEY ("userId") REFERENCES public."user"(id);


--
-- Name: shift_categories FK_9760db3f67adc262da10a3d837d; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shift_categories
    ADD CONSTRAINT "FK_9760db3f67adc262da10a3d837d" FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE RESTRICT;


--
-- Name: payroll_run FK_9d6bbde09147e649d8918a6f8a1; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_run
    ADD CONSTRAINT "FK_9d6bbde09147e649d8918a6f8a1" FOREIGN KEY ("generatedById") REFERENCES public."user"(id);


--
-- Name: payroll_item FK_9f10b042671e27a74116232319c; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_item
    ADD CONSTRAINT "FK_9f10b042671e27a74116232319c" FOREIGN KEY ("payrollRunId") REFERENCES public.payroll_run(id) ON DELETE CASCADE;


--
-- Name: password_reset_token FK_a4e53583f7a8ab7d01cded46a41; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_reset_token
    ADD CONSTRAINT "FK_a4e53583f7a8ab7d01cded46a41" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: employee_allowance FK_a6171bbc42e2939714f69edbaa0; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_allowance
    ADD CONSTRAINT "FK_a6171bbc42e2939714f69edbaa0" FOREIGN KEY ("employeeId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: employee_shift_assignment_history FK_a85e36a7f94cce729d8f230d377; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_shift_assignment_history
    ADD CONSTRAINT "FK_a85e36a7f94cce729d8f230d377" FOREIGN KEY (new_category_id) REFERENCES public.shift_categories(id) ON DELETE RESTRICT;


--
-- Name: payroll_run FK_aa83649c01916cb133ed61ce95d; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_run
    ADD CONSTRAINT "FK_aa83649c01916cb133ed61ce95d" FOREIGN KEY ("companyId") REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: company_backup FK_aaa1e0a4d572377a04516819e13; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_backup
    ADD CONSTRAINT "FK_aaa1e0a4d572377a04516819e13" FOREIGN KEY ("companyId") REFERENCES public.company(id);


--
-- Name: user_session FK_b5eb7aa08382591e7c2d1244fe5; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_session
    ADD CONSTRAINT "FK_b5eb7aa08382591e7c2d1244fe5" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: payroll_approval FK_b6aa4c6a837046af6fa4313a76c; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_approval
    ADD CONSTRAINT "FK_b6aa4c6a837046af6fa4313a76c" FOREIGN KEY ("approverId") REFERENCES public."user"(id);


--
-- Name: deduction_tier FK_b7c71d6b4421db5ca4753efb945; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deduction_tier
    ADD CONSTRAINT "FK_b7c71d6b4421db5ca4753efb945" FOREIGN KEY ("deductionConfigId") REFERENCES public.payroll_deduction_config(id) ON DELETE CASCADE;


--
-- Name: payslip FK_bb00a5ce2a182fb4f9171844f93; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payslip
    ADD CONSTRAINT "FK_bb00a5ce2a182fb4f9171844f93" FOREIGN KEY ("processedById") REFERENCES public."user"(id);


--
-- Name: employee_allowance FK_c5f787161375de8b7db1f2c5a04; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_allowance
    ADD CONSTRAINT "FK_c5f787161375de8b7db1f2c5a04" FOREIGN KEY ("companyId") REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: payroll_run FK_c8f1830696ad0f82e791587ac1e; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_run
    ADD CONSTRAINT "FK_c8f1830696ad0f82e791587ac1e" FOREIGN KEY ("approvedByFinanceId") REFERENCES public."user"(id);


--
-- Name: user_session FK_d8c3e2e4e4e9694a872cccc7f75; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_session
    ADD CONSTRAINT "FK_d8c3e2e4e4e9694a872cccc7f75" FOREIGN KEY ("companyId") REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: work_shifts FK_e3ed33d501568cd8a37546fe59b; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.work_shifts
    ADD CONSTRAINT "FK_e3ed33d501568cd8a37546fe59b" FOREIGN KEY (category_id) REFERENCES public.shift_categories(id) ON DELETE RESTRICT;


--
-- Name: document FK_efb7e46d33872b088a2014d7975; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document
    ADD CONSTRAINT "FK_efb7e46d33872b088a2014d7975" FOREIGN KEY ("uploadedById") REFERENCES public."user"(id);


--
-- Name: employee_shift_assignment_history FK_f1c309ff4af422c9a5f5a9b7310; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_shift_assignment_history
    ADD CONSTRAINT "FK_f1c309ff4af422c9a5f5a9b7310" FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE RESTRICT;


--
-- Name: payroll_item FK_f27bb809352b2829a7117c82f99; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payroll_item
    ADD CONSTRAINT "FK_f27bb809352b2829a7117c82f99" FOREIGN KEY ("companyId") REFERENCES public.company(id);


--
-- Name: payslip FK_f5b288c66a9b5dd44979cb0eee3; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payslip
    ADD CONSTRAINT "FK_f5b288c66a9b5dd44979cb0eee3" FOREIGN KEY ("employeeId") REFERENCES public."user"(id);


--
-- Name: employee_salary_structure FK_f805ca30cc4eee4467d168b6a39; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_salary_structure
    ADD CONSTRAINT "FK_f805ca30cc4eee4467d168b6a39" FOREIGN KEY ("companyId") REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: employee_shift_assignment_history FK_fb7f92a7a1b12f7026caf3d7ca1; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_shift_assignment_history
    ADD CONSTRAINT "FK_fb7f92a7a1b12f7026caf3d7ca1" FOREIGN KEY (previous_category_id) REFERENCES public.shift_categories(id) ON DELETE RESTRICT;


--
-- PostgreSQL database dump complete
--


