import bcrypt from 'bcrypt';
import { Connection, EntityManager, ILike } from 'typeorm';
import { randomBytes } from 'crypto';
import { Company } from '../entity/Company';
import { PayrollSetting } from '../entity/PayrollSetting';
import { User } from '../entity/User';
import { Department } from '../entity/Department';
import { EmployeeSalaryStructure } from '../entity/EmployeeSalaryStructure';
import { AllowanceType, EmployeeAllowance } from '../entity/EmployeeAllowance';
import { PayrollDeductionService } from './PayrollDeductionService';
import { UserRole } from '../middleware/permissions';
import { sendAccountActivationEmail } from './emailService';
import {
  AccountTokenPurpose,
  createAccountActionUrl,
  createAccountToken
} from './accountTokens';
import { seedDefaultDepartments } from './seedDepartments';
import { seedDefaultLeavePolicies } from './seedLeavePolicies';

export interface CompanyLeaderInput {
  name: string;
  email: string;
  phone?: string;
}

export interface EmployeeInvitationInput extends CompanyLeaderInput {
  employeeNumber?: string;
  nationalId?: string;
  kraPin?: string;
  nssfNumber?: string;
  nhifNumber?: string;
  bankAccountNumber?: string;
  bankAccountName?: string;
  bankName?: string;
  position?: string;
  departmentId: number;
  dateOfJoining?: Date;
  grossSalary?: number;
  basicSalary?: number;
  netSalary?: number;
  salaryType?: 'BASIC' | 'GROSS' | 'NET';
  allowances?: Array<{
    allowanceType: AllowanceType;
    amount: number;
    customAllowanceName?: string;
    description?: string;
  }>;
}

export interface CompanyOnboardingInput {
  company: {
    name: string;
    email?: string;
    phone?: string;
    kraPin?: string;
    address?: string;
    city?: string;
    postalCode?: string;
  };
  initialUsers: {
    ceo: CompanyLeaderInput;
    managing_director: CompanyLeaderInput;
    hr_manager: CompanyLeaderInput;
  };
}

export type AccountInvitationSender = (
  name: string,
  email: string,
  url: string,
  purpose: AccountTokenPurpose
) => Promise<boolean>;

const COMPANY_ROLES: Array<keyof CompanyOnboardingInput['initialUsers']> = [
  'ceo',
  'managing_director',
  'hr_manager'
];

function validateLeader(input: CompanyLeaderInput, role: string): CompanyLeaderInput {
  const name = typeof input?.name === 'string' ? input.name.trim() : '';
  const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
  const phone = typeof input?.phone === 'string' ? input.phone.trim() : undefined;
  if (
    name.length < 2 ||
    name.length > 100 ||
    /[\u0000-\u001f\u007f]/.test(name) ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    (phone !== undefined && phone.length > 40)
  ) {
    throw new Error(`Invalid ${role} invitation details`);
  }
  return { name, email, phone };
}

function validateCompany(input: CompanyOnboardingInput['company']): CompanyOnboardingInput['company'] {
  const name = typeof input?.name === 'string' ? input.name.trim() : '';
  if (!name || name.length > 200 || /[\u0000-\u001f\u007f]/.test(name)) {
    throw new Error('Invalid company details');
  }
  return {
    name,
    email: input.email?.trim() || undefined,
    phone: input.phone?.trim() || undefined,
    kraPin: input.kraPin?.trim() || undefined,
    address: input.address?.trim() || undefined,
    city: input.city?.trim() || undefined,
    postalCode: input.postalCode?.trim() || undefined
  };
}

async function createInvitedUser(
  manager: EntityManager,
  company: Company,
  role: UserRole,
  input: CompanyLeaderInput,
  sendInvitation: AccountInvitationSender,
  beforeSending?: (manager: EntityManager, user: User) => Promise<void>,
  additionalUserDetails: Partial<User> = {}
): Promise<User> {
  const userRepository = manager.getRepository(User);
  const existing = await userRepository.findOne({
    where: { email: ILike(input.email), companyId: company.id }
  });
  if (existing) {
    throw new Error('An invited email is already in use for this company');
  }

  const token = createAccountToken();
  const invitePassword = randomBytes(32).toString('hex');
  const user = userRepository.create({
    ...additionalUserDetails,
    name: input.name,
    email: input.email,
    phone: input.phone,
    password: await bcrypt.hash(invitePassword, 10),
    role,
    companyId: company.id,
    isActive: false,
    isActivated: false,
    isTemporaryPassword: false,
    requirePasswordChange: true,
    forcePasswordChange: true,
    accountTokenHash: token.tokenHash,
    accountTokenExpiresAt: token.expiresAt,
    accountTokenPurpose: 'activation'
  });
  const savedUser = await userRepository.save(user);
  if (beforeSending) {
    await beforeSending(manager, savedUser);
  }

  const actionUrl = createAccountActionUrl(token.token);
  const sent = await sendInvitation(savedUser.name || input.name, savedUser.email, actionUrl, 'activation');
  if (!sent) {
    throw new Error('Account invitation delivery failed');
  }
  return savedUser;
}

  export async function inviteEmployee(
    connection: Pick<Connection, 'manager'>,
    companyId: number,
    input: EmployeeInvitationInput,
    role: Exclude<UserRole, 'system_admin'>,
    sendInvitation: AccountInvitationSender = sendAccountActivationEmail
  ): Promise<Pick<User, 'id' | 'name' | 'email' | 'role' | 'departmentId' | 'employeeNumber' | 'grossSalary'>> {
    const employee = validateLeader(input, role);
    if (!Number.isInteger(input.departmentId) || input.departmentId <= 0) {
      throw new Error('Invalid department');
    }
    if (input.grossSalary !== undefined && (!Number.isFinite(input.grossSalary) || input.grossSalary < 0)) {
      throw new Error('Invalid salary');
    }
    if (input.allowances?.some(allowance =>
      !Object.values(AllowanceType).includes(allowance.allowanceType) ||
      !Number.isFinite(allowance.amount) ||
      allowance.amount < 0
    )) {
      throw new Error('Invalid allowance details');
    }

    return connection.manager.transaction(async manager => {
      const company = await manager.getRepository(Company).findOne({ where: { id: companyId } });
      if (!company || !company.isActive || company.isDeleted) {
        throw new Error('Company is not available');
      }
      const department = await manager.getRepository(Department).findOne({
        where: { id: input.departmentId, companyId }
      });
      if (!department) {
        throw new Error('Department does not belong to this company');
      }
      if (input.employeeNumber && await manager.getRepository(User).findOne({ where: { employeeNumber: input.employeeNumber } })) {
        throw new Error('Employee number already exists');
      }

      const additionalUserDetails: Partial<User> = {
        employeeNumber: input.employeeNumber,
        nationalId: input.nationalId,
        kraPin: input.kraPin,
        nssfNumber: input.nssfNumber,
        nhifNumber: input.nhifNumber,
        bankAccountNumber: input.bankAccountNumber,
        bankAccountName: input.bankAccountName,
        bankName: input.bankName,
        position: input.position,
        departmentId: input.departmentId,
        dateOfJoining: input.dateOfJoining,
        grossSalary: input.grossSalary
      };

      const user = await createInvitedUser(manager, company, role, employee, sendInvitation, async (transactionManager, invitedUser) => {
        const allowanceRepository = transactionManager.getRepository(EmployeeAllowance);
        const allowances = (input.allowances || []).map(allowance => allowanceRepository.create({
          employeeId: invitedUser.id,
          companyId,
          allowanceType: allowance.allowanceType,
          amount: allowance.amount,
          customAllowanceName: allowance.customAllowanceName,
          description: allowance.description,
          isActive: true
        }));
        if (allowances.length) {
          await allowanceRepository.save(allowances);
        }

        const salaryProvided = input.grossSalary !== undefined &&
          input.basicSalary !== undefined &&
          input.netSalary !== undefined &&
          input.salaryType !== undefined;
        if (salaryProvided) {
          const deductions = await PayrollDeductionService.calculateDeductions(input.grossSalary!, companyId);
          invitedUser.basicSalary = input.basicSalary;
          invitedUser.grossSalary = input.grossSalary;
          invitedUser.netSalary = input.netSalary;
          invitedUser.salaryType = input.salaryType;
          await transactionManager.getRepository(User).save(invitedUser);
          const structure = new EmployeeSalaryStructure();
          structure.employeeId = invitedUser.id;
          structure.companyId = companyId;
          structure.basicSalary = input.basicSalary!;
          structure.grossSalary = input.grossSalary!;
          structure.netSalary = input.netSalary!;
          structure.salaryType = input.salaryType!;
          structure.totalAllowances = allowances.reduce((total, allowance) => total + Number(allowance.amount), 0);
          structure.allowanceBreakdown = allowances.map(allowance => ({
            allowanceType: allowance.allowanceType,
            amount: Number(allowance.amount),
            customAllowanceName: allowance.customAllowanceName
          }));
          structure.totalDeductions = deductions.totalEmployeeDeductions;
          structure.deductionBreakdown = deductions.breakdown.map(deduction => ({
            name: deduction.name,
            amount: deduction.totalDeduction,
            employeeAmount: deduction.employeeDeduction,
            employerAmount: deduction.employerDeduction
          }));
          structure.effectiveFrom = new Date();
          structure.isActive = true;
          await transactionManager.getRepository(EmployeeSalaryStructure).save(structure);
        }
      }, additionalUserDetails);

      return {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        departmentId: user.departmentId,
        employeeNumber: user.employeeNumber,
        grossSalary: user.grossSalary
      };
    });
  }

export async function createCompanyWithInitialLeadership(
  connection: Pick<Connection, 'manager'>,
  rawInput: CompanyOnboardingInput,
  sendInvitation: AccountInvitationSender = sendAccountActivationEmail
): Promise<{ company: Company; users: Array<Pick<User, 'id' | 'name' | 'email' | 'role'>> }> {
  const companyInput = validateCompany(rawInput?.company);
  const initialUsers = {} as CompanyOnboardingInput['initialUsers'];
  for (const role of COMPANY_ROLES) {
    initialUsers[role] = validateLeader(rawInput?.initialUsers?.[role], role);
  }

  const uniqueEmails = new Set(COMPANY_ROLES.map(role => initialUsers[role].email));
  if (uniqueEmails.size !== COMPANY_ROLES.length) {
    throw new Error('Initial company leaders must have distinct email addresses');
  }

  return connection.manager.transaction(async manager => {
    const companyRepository = manager.getRepository(Company);
    const company = await companyRepository.save(companyRepository.create(companyInput));

    await manager.getRepository(PayrollSetting).save(
      manager.getRepository(PayrollSetting).create({
        companyId: company.id,
        payPeriod: 'MONTHLY',
        payDay: 25,
        currency: 'KES',
        taxYearStart: '01-01',
        payePersonalRelief: 2400,
        payeInsuranceReliefRate: 15,
        payeInsuranceReliefCap: 5000,
        nssfLowerEarningsLimit: 7000,
        nssfUpperEarningsLimit: 72000,
        nssfEmployeeRate: 6,
        nssfEmployerRate: 6,
        nssfMaxEmployeeDeduction: 4320,
        nssfMaxEmployerDeduction: 4320,
        shifRate: 2.75,
        housingLevyEmployeeRate: 1.5,
        housingLevyEmployerRate: 1.5
      })
    );

    await seedDefaultDepartments(company.id, manager);
    await seedDefaultLeavePolicies(company.id, manager);

    const users: User[] = [];
    for (const role of COMPANY_ROLES) {
      users.push(await createInvitedUser(
        manager,
        company,
        role as UserRole,
        initialUsers[role],
        sendInvitation
      ));
    }

    return {
      company,
      users: users.map(({ id, name, email, role }) => ({ id, name, email, role }))
    };
  });
}

export async function inviteCompanyUser(
  connection: Pick<Connection, 'manager'>,
  companyId: number,
  input: CompanyLeaderInput,
  role: 'hr_manager',
  sendInvitation: AccountInvitationSender = sendAccountActivationEmail,
  grossSalary?: number
): Promise<Pick<User, 'id' | 'name' | 'email' | 'role'>> {
  const leader = validateLeader(input, role);
  if (grossSalary !== undefined && (!Number.isFinite(grossSalary) || grossSalary < 0)) {
    throw new Error('Invalid HR salary');
  }
  return connection.manager.transaction(async manager => {
    const company = await manager.getRepository(Company).findOne({ where: { id: companyId } });
    if (!company || !company.isActive || company.isDeleted) {
      throw new Error('Company is not available');
    }
    const user = await createInvitedUser(manager, company, role, leader, sendInvitation, async (transactionManager, invitedUser) => {
      if (!grossSalary) return;
      const deductions = await PayrollDeductionService.calculateDeductions(grossSalary, companyId);
      invitedUser.basicSalary = grossSalary;
      invitedUser.grossSalary = grossSalary;
      invitedUser.netSalary = grossSalary - deductions.totalEmployeeDeductions;
      invitedUser.salaryType = 'GROSS';
      await transactionManager.getRepository(User).save(invitedUser);

      const salaryStructure = new EmployeeSalaryStructure();
      salaryStructure.employeeId = invitedUser.id;
      salaryStructure.companyId = companyId;
      salaryStructure.basicSalary = grossSalary;
      salaryStructure.grossSalary = grossSalary;
      salaryStructure.netSalary = grossSalary - deductions.totalEmployeeDeductions;
      salaryStructure.salaryType = 'GROSS';
      salaryStructure.totalAllowances = 0;
      salaryStructure.totalDeductions = deductions.totalEmployeeDeductions;
      salaryStructure.deductionBreakdown = deductions.breakdown.map(deduction => ({
        name: deduction.name,
        type: deduction.deductionType,
        amount: deduction.totalDeduction,
        employeeAmount: deduction.employeeDeduction,
        employerAmount: deduction.employerDeduction,
        appliedTo: deduction.appliedTo
      }));
      salaryStructure.effectiveFrom = new Date();
      salaryStructure.isActive = true;
      await transactionManager.getRepository(EmployeeSalaryStructure).save(salaryStructure);
    });
    return { id: user.id, name: user.name, email: user.email, role: user.role };
  });
}
