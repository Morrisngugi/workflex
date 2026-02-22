import { getRepository } from 'typeorm';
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
export async function seedDefaultLeavePolicies(companyId: number) {
  try {
    const policyRepository = getRepository(LeavePolicy);
    
    // Check if policies already exist for this company
    const existingCount = await policyRepository.count({
      where: { companyId }
    });
    
    if (existingCount > 0) {
      console.log(`[SEED] Leave policies already exist for company ${companyId}`);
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
    console.log(`[SEED] ✅ Seeded ${policies.length} leave policies for company ${companyId}`);
  } catch (error) {
    console.error('[SEED] Error seeding leave policies:', error);
  }
}

/**
 * Ensure all existing companies have leave policies
 * This is called at startup as a fallback to ensure all companies have policies
 */
export async function seedMissingLeavePolicies() {
  try {
    console.log('[SEED] Starting seedMissingLeavePolicies...');
    const companyRepository = getRepository(Company);
    const policyRepository = getRepository(LeavePolicy);
    
    // Get all companies
    const companies = await companyRepository.find();
    console.log(`[SEED] Found ${companies.length} companies for leave policy check`);
    
    if (companies.length === 0) {
      console.log('[SEED] No companies found, skipping leave policy seeding');
      return;
    }
    
    // For each company, check if it has policies
    for (const company of companies) {
      const existingPolicies = await policyRepository.find({
        where: { companyId: company.id }
      });
      
      const policyCount = existingPolicies.length;
      console.log(`[SEED] Company ${company.id} (${company.name}) has ${policyCount} leave policies`);
      
      if (policyCount === 0) {
        // No policies at all - seed all defaults
        console.log(`[SEED] Company ${company.id} missing leave policies, seeding all...`);
        await seedDefaultLeavePolicies(company.id);
      } else if (policyCount < DEFAULT_LEAVE_POLICIES.length) {
        // Has some policies - add missing ones (for incremental updates)
        const existingTypes = new Set(existingPolicies.map(p => p.leaveType));
        console.log(`[SEED] Existing policy types: ${Array.from(existingTypes).join(', ')}`);
        
        const missingPolicies = DEFAULT_LEAVE_POLICIES.filter(
          policy => !existingTypes.has(policy.leaveType)
        );
        
        console.log(`[SEED] Missing policy types: ${missingPolicies.map(p => p.leaveType).join(', ')}`);
        
        if (missingPolicies.length > 0) {
          console.log(`[SEED] Company ${company.id} missing ${missingPolicies.length} leave policies, adding...`);
          const policiesToAdd = missingPolicies.map(policy =>
            policyRepository.create({
              ...policy,
              companyId: company.id,
              isActive: true
            })
          );
          
          await policyRepository.save(policiesToAdd);
          console.log(`[SEED] ✅ Added ${policiesToAdd.length} missing leave policies to company ${company.id}`);
        }
      }
    }
    
    console.log('[SEED] ✅ Leave policy seeding check complete');
  } catch (error) {
    console.error('[SEED] Error in seedMissingLeavePolicies:', error);
  }
}
