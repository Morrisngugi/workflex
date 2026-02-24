import { createConnection } from 'typeorm';
import { User } from '../src/entity/User';
import { EmployeeAllowance } from '../src/entity/EmployeeAllowance';
import { EmployeeSalaryStructure } from '../src/entity/EmployeeSalaryStructure';

async function queryDatabase() {
  try {
    console.log('Connecting to Railway database...');
    
    // Use DATABASE_URL from Railway environment
    const databaseUrl = process.env.DATABASE_URL || 
      'postgresql://postgres:uqdzOsbyOgAECfUKjqDYZewdzRSHQhJC@postgres.railway.internal:5432/railway';
    
    const connection = await createConnection({
      type: 'postgres',
      url: databaseUrl,
      entities: [User, EmployeeAllowance, EmployeeSalaryStructure],
      synchronize: false,
      logging: false,
    });

    console.log('Connected successfully!\n');

    // Query employees
    const employees = await connection
      .getRepository(User)
      .createQueryBuilder('user')
      .where('user.role = :role', { role: 'employee' })
      .orderBy('user.updatedAt', 'DESC')
      .limit(3)
      .getMany();

    console.log('=== LATEST EMPLOYEES ===');
    employees.forEach(emp => {
      console.log(`\nEmployee: ${emp.name} (ID: ${emp.id})`);
      console.log(`  Email: ${emp.email}`);
      console.log(`  Basic Salary: ${emp.basicSalary || 'NULL'}`);
      console.log(`  Gross Salary: ${emp.grossSalary || 'NULL'}`);
      console.log(`  Net Salary: ${emp.netSalary || 'NULL'}`);
      console.log(`  Salary Type: ${emp.salaryType || 'NULL'}`);
    });

    // Query allowances for each employee
    console.log('\n\n=== EMPLOYEE ALLOWANCES ===');
    for (const emp of employees) {
      const allowances = await connection
        .getRepository(EmployeeAllowance)
        .find({
          where: { employeeId: emp.id },
          order: { createdAt: 'DESC' }
        });
      
      if (allowances.length > 0) {
        console.log(`\n${emp.name} (${emp.id}) - ${allowances.length} allowance(s):`);
        allowances.forEach(a => {
          console.log(`  - ${a.allowanceType}: ${a.amount} KES ${a.isActive ? '(Active)' : '(Inactive)'}`);
        });
      } else {
        console.log(`\n${emp.name} (${emp.id}) - No allowances`);
      }
    }

    // Query salary structures
    console.log('\n\n=== SALARY STRUCTURES ===');
    for (const emp of employees) {
      const structures = await connection
        .getRepository(EmployeeSalaryStructure)
        .find({
          where: { employeeId: emp.id },
          order: { createdAt: 'DESC' },
          take: 2
        });
      
      if (structures.length > 0) {
        console.log(`\n${emp.name} (${emp.id}) - ${structures.length} structure(s):`);
        structures.forEach((s, idx) => {
          console.log(`  ${idx + 1}. ${s.isActive ? '[ACTIVE]' : '[INACTIVE]'} Type: ${s.salaryType}`);
          console.log(`     Basic: ${s.basicSalary} | Gross: ${s.grossSalary} | Net: ${s.netSalary}`);
          console.log(`     Total Allowances: ${s.totalAllowances}`);
          console.log(`     Total Deductions: ${s.totalDeductions}`);
          console.log(`     Effective From: ${s.effectiveFrom}`);
        });
      } else {
        console.log(`\n${emp.name} (${emp.id}) - No salary structures`);
      }
    }

    await connection.close();
    console.log('\n\nDatabase connection closed.');
  } catch (error) {
    console.error('Error querying database:', error);
    process.exit(1);
  }
}

queryDatabase();
