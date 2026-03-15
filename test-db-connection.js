const { Client } = require('pg');

const client = new Client({
  connectionString: process.env.DATABASE_URL || 'postgresql://postgres:uqdzOsbyOgAECfUKjqDYZewdzRSHQhJC@metro.proxy.rlwy.net:55497/railway',
  ssl: { rejectUnauthorized: false }
});

client.connect()
  .then(() => {
    console.log('Connected successfully!');
    return client.end();
  })
  .catch(err => {
    console.error('Connection failed:', err);
  });
