import { EntityManager, getRepository } from 'typeorm';
import { LeavePolicy } from '../entity/LeavePolicy';
import { Company } from '../entity/Company';

export const DEFAULT_LEAVE_POLICIES = [
  {
    leaveType: 'Annual Leave',
    daysPerYear: 21,
    description: 'Annual paid leave for rest and recreation',
    accrualPeriod: 'calendar_year',
    isCarryoverAllowed: true,
    maxCarryoverDays: 5,
    requiresApproval: true,
    canRequestPartial: false
  },
  {
    leaveType: 'Sick Leave',
    daysPerYear: 7,
    description: 'Leave for medical or health-related reasons',
    accrualPeriod: 'calendar_year',
    isCarryoverAllowed: false,
    maxCarryoverDays: 0,
    requiresApproval: true,
    canRequestPartial: false
  },
  {
    leaveType: 'Bereavement Leave',
    daysPerYear: 3,
    description: 'Leave for attending funeral or grieving',
    accrualPeriod: 'calendar_year',
    isCarryoverAllowed: false,
    maxCarryoverDays: 0,
    requiresApproval: true,
    canRequestPartial: false
  }
];

/**
 * Seed default leave policies for newly created companies
 * This should be called when a new company is created
 */
export async function seedDefaultLeavePolicies(companyId: number, manager?: EntityManager) {
  try {
    const policyRepository = manager
      ? manager.getRepository(LeavePolicy)
      : getRepository(LeavePolicy);
    
    // Check if policies already exist for this company
    const existingCount = await policyRepository.count({
      where: { companyId }
    });
    
    if (existingCount > 0) {

      return;
    }
    
    // Create default policies for the company
    const policies = DEFAULT_LEAVE_POLICIES.map(policy => 
      policyRepository.create({
        ...policy,
        companyId,
        isActive: true
      })
    );
    
    await policyRepository.save(policies);

  } catch (error) {
    console.error('[SEED] Error seeding leave policies:', error);
    if (manager) throw error;
  }
}

/**
 * Ensure all existing companies have leave policies
 * This is called at startup as a fallback to ensure all companies have policies
 */
export async function seedMissingLeavePolicies() {
  try {

    const companyRepository = getRepository(Company);
    const policyRepository = getRepository(LeavePolicy);
    
    // Get all companies
    const companies = await companyRepository.find();

    
    if (companies.length === 0) {

      return;
    }
    
    // For each company, check if it has policies
    for (const company of companies) {
      const existingPolicies = await policyRepository.find({
        where: { companyId: company.id }
      });
      
      const policyCount = existingPolicies.length;

      
      if (policyCount === 0) {
        // No policies at all - seed all defaults

        await seedDefaultLeavePolicies(company.id);
      } else if (policyCount < DEFAULT_LEAVE_POLICIES.length) {
        // Has some policies - add missing ones (for incremental updates)
        const existingTypes = new Set(existingPolicies.map(p => p.leaveType));

        
        const missingPolicies = DEFAULT_LEAVE_POLICIES.filter(
          policy => !existingTypes.has(policy.leaveType)
        );
        

        
        if (missingPolicies.length > 0) {

          const policiesToAdd = missingPolicies.map(policy =>
            policyRepository.create({
              ...policy,
              companyId: company.id,
              isActive: true
            })
          );
          
          await policyRepository.save(policiesToAdd);

        }
      }
    }
    

  } catch (error) {
    console.error('[SEED] Error in seedMissingLeavePolicies:', error);
  }
}
