import { getRepository } from 'typeorm';
import { Department } from '../entity/Department';
import { Company } from '../entity/Company';

/** COMMON DEPARTMENTS FOR ORGANIZATIONS
 * 
 * This document outlines recommended departments that most organizations use.
 * When an HR manager creates an account, these departments can be automatically seeded.
 */

export const COMMON_DEPARTMENTS = [
  {
    name: "Human Resources",
    description: "Manages recruitment, employee relations, training, and payroll administration",
    abbreviation: "HR"
  },
  {
    name: "Finance & Accounting",
    description: "Handles financial planning, accounting, budgeting, and financial reporting",
    abbreviation: "FIN"
  },
  {
    name: "Operations",
    description: "Oversees daily operational activities, logistics, and resource management",
    abbreviation: "OPS"
  },
  {
    name: "Sales",
    description: "Responsible for revenue generation, customer acquisition, and account management",
    abbreviation: "SALES"
  },
  {
    name: "Marketing",
    description: "Develops marketing strategies, campaigns, and brand management",
    abbreviation: "MKT"
  },
  {
    name: "Information Technology",
    description: "Manages IT infrastructure, systems, security, and technical support",
    abbreviation: "IT"
  },
  {
    name: "Software Development",
    description: "Designs, develops, and maintains software applications and systems",
    abbreviation: "DEV"
  },
  {
    name: "Quality Assurance",
    description: "Ensures software quality through testing, automation, and quality standards",
    abbreviation: "QA"
  },
  {
    name: "DevOps & Infrastructure",
    description: "Manages cloud infrastructure, deployment pipelines, and system reliability",
    abbreviation: "DEVOPS"
  },
  {
    name: "Product Development",
    description: "Designs, develops, and improves products and services",
    abbreviation: "PROD"
  },
  {
    name: "Customer Support",
    description: "Provides customer service, handles inquiries, and resolves customer issues",
    abbreviation: "SUPP"
  },
  {
    name: "Supply Chain & Procurement",
    description: "Manages procurement, vendor relationships, and supply chain logistics",
    abbreviation: "SCPT"
  },
  {
    name: "Legal & Compliance",
    description: "Handles legal matters, compliance, contracts, and risk management",
    abbreviation: "LEGAL"
  },
  {
    name: "Administration",
    description: "Manages administrative tasks, facilities, and general operations support",
    abbreviation: "ADMIN"
  },
  {
    name: "Research & Development",
    description: "Conducts research and develops innovative solutions and technologies",
    abbreviation: "R&D"
  },
  {
    name: "Training & Development",
    description: "Provides employee training, development programs, and skill enhancement",
    abbreviation: "TRAIN"
  },
  {
    name: "Executive Management",
    description: "Senior leadership and strategic direction of the organization",
    abbreviation: "EXEC"
  },
  {
    name: "Data Analytics",
    description: "Analyzes data, creates insights, and develops analytics solutions",
    abbreviation: "DATA"
  },
  {
    name: "Security & Compliance",
    description: "Ensures cybersecurity, data protection, and regulatory compliance",
    abbreviation: "SEC"
  }
];

/**
 * Seed default departments for newly created companies
 * This should be called when a new company is created
 */
export async function seedDefaultDepartments(companyId: number) {
  try {
    const departmentRepository = getRepository(Department);
    
    // Check if departments already exist for this company
    const existingCount = await departmentRepository.count({
      where: { companyId }
    });
    
    if (existingCount > 0) {
      console.log(`[SEED] Departments already exist for company ${companyId}`);
      return;
    }
    
    // Create departments for the company
    const departments = COMMON_DEPARTMENTS.map(dept => 
      departmentRepository.create({
        name: dept.name,
        description: dept.description,
        companyId
      })
    );
    
    await departmentRepository.save(departments);
    console.log(`[SEED] ✅ Seeded ${departments.length} departments for company ${companyId}`);
  } catch (error) {
    console.error('[SEED] Error seeding departments:', error);
  }
}

/**
 * Seed departments for all existing companies that don't have them yet
 * This is called at startup as a fallback to ensure all companies have departments
 * ALSO handles incremental additions when COMMON_DEPARTMENTS is expanded
 */
export async function seedMissingDepartments() {
  try {
    console.log('[SEED] Starting seedMissingDepartments...');
    const companyRepository = getRepository(Company);
    const departmentRepository = getRepository(Department);
    
    // Get all companies
    const companies = await companyRepository.find();
    console.log(`[SEED] Found ${companies.length} companies`);
    console.log(`[SEED] COMMON_DEPARTMENTS has ${COMMON_DEPARTMENTS.length} total departments`);
    
    if (companies.length === 0) {
      console.log('[SEED] No companies found, skipping department seeding');
      return;
    }
    
    // For each company, check if it has departments
    for (const company of companies) {
      const existingDepartments = await departmentRepository.find({
        where: { companyId: company.id }
      });
      
      const departmentCount = existingDepartments.length;
      console.log(`[SEED] Company ${company.id} (${company.name}) has ${departmentCount} departments`);
      
      if (departmentCount === 0) {
        // No departments at all - seed all 19
        console.log(`[SEED] Company ${company.id} has no departments, seeding all...`);
        await seedDefaultDepartments(company.id);
      } else {
        // Has some departments - add missing ones (for incremental updates)
        const existingNames = new Set(existingDepartments.map(d => d.name));
        console.log(`[SEED] Existing department names: ${Array.from(existingNames).join(', ')}`);
        
        const missingDepartments = COMMON_DEPARTMENTS.filter(
          dept => !existingNames.has(dept.name)
        );
        
        console.log(`[SEED] Missing departments to add: ${missingDepartments.map(d => d.name).join(', ')}`);
        
        if (missingDepartments.length > 0) {
          console.log(`[SEED] Company ${company.id} missing ${missingDepartments.length} departments, adding...`);
          const departmentsToAdd = missingDepartments.map(dept =>
            departmentRepository.create({
              name: dept.name,
              description: dept.description,
              companyId: company.id
            })
          );
          
          await departmentRepository.save(departmentsToAdd);
          console.log(`[SEED] ✅ Added ${departmentsToAdd.length} missing departments to company ${company.id}`);
        } else {
          console.log(`[SEED] Company ${company.id} has all departments up to date`);
        }
      }
    }
    
    console.log('[SEED] ✅ Department seeding check complete');
  } catch (error) {
    console.error('[SEED] Error in seedMissingDepartments:', error);
  }
}

