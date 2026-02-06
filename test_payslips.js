const fetch = (...args) => import('node-fetch').then(({default: fetch}) => fetch(...args));

const BASE_URL = 'http://localhost:4000/api';

async function testPayslipsApi() {
  try {
    // First, let's check what users exist
    console.log('Checking database for users...');
    
    // Let's try with a hardcoded token to see what error we get
    const testToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6NCwibmFtZSI6IkpvaG4gRG9lIiwicm9sZSI6ImVtcGxveWVlIiwiaWF0IjoxNzM4Nzc2MDAwfQ.test';
    
    const payslipsRes = await fetch(`${BASE_URL}/employee/my-payslips`, {
      headers: {
        'Authorization': `Bearer ${testToken}`
      }
    });

    console.log('Payslips endpoint status:', payslipsRes.status);
    const payslipsData = await payslipsRes.text();
    console.log('Payslips response:', payslipsData);

  } catch (error) {
    console.error('Error:', error.message);
  }
}

testPayslipsApi();
