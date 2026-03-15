const { Client } = require('pg');

const client = new Client({
  connectionString: process.env.DATABASE_URL || 'postgresql://postgres:uqdzOsbyOgAECfUKjqDYZewdzRSHQhJC@metro.proxy.rlwy.net:55497/railway',
  ssl: { rejectUnauthorized: false }
});

client.connect()
  .then(async () => {
    console.log('Connected successfully!');
    // Query for employees in company 'cab yetu'
    const res = await client.query("SELECT * FROM \"user\" WHERE \"companyId\" = (SELECT id FROM company WHERE LOWER(name) = 'cab yetu' LIMIT 1)");
    console.log('Employees in cab yetu:', res.rows);
    await client.end();
  })
  .catch(err => {
    console.error('Connection failed:', err);
  });
