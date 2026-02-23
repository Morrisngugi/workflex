// Check environment variables before build
const requiredEnvVars = ['NEXT_PUBLIC_API_URL'];

console.log('\n=== Environment Variables Check ===');
requiredEnvVars.forEach(varName => {
  const value = process.env[varName];
  if (value) {
    console.log(`✓ ${varName}: ${value}`);
  } else {
    console.warn(`⚠ ${varName}: NOT SET - will use default`);
  }
});
console.log('===================================\n');

// Exit successfully even if not set (fallback will be used)
process.exit(0);
