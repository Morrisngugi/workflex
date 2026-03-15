const { Client } = require('pg');

const client = new Client({
  connectionString: process.env.DATABASE_URL || 'postgresql://postgres:uqdzOsbyOgAECfUKjqDYZewdzRSHQhJC@metro.proxy.rlwy.net:55497/railway',
  ssl: { rejectUnauthorized: false }
});

async function main() {
  try {
    await client.connect();
    console.log('Connected successfully!');
    // Get all companies
    const companiesRes = await client.query('SELECT id, name FROM company');
    const companies = companiesRes.rows;
    console.log(`Total companies: ${companies.length}`);
    for (const company of companies) {
      console.log(`\nCompany: ${company.name} (ID: ${company.id})`);
      const employeesRes = await client.query('SELECT id, name, email FROM "user" WHERE "companyId" = $1', [company.id]);
      if (employeesRes.rows.length === 0) {
        console.log('  No employees found.');
      } else {
        for (const emp of employeesRes.rows) {
          console.log(`  Employee: ${emp.name || '(no name)'} (${emp.email}) [ID: ${emp.id}]`);
        }
      }
    }
    await client.end();
  } catch (err) {
    console.error('Error:', err);
    await client.end();
  }
}

main();
