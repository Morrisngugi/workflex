import bcrypt from 'bcrypt';
import { getRepository } from 'typeorm';
import { User } from '../entity/User';

export async function seedDefaultAdmin() {
  try {
    const userRepo = getRepository(User);
    
    // Check if any system admin exists
    const adminExists = await userRepo.findOne({ where: { role: 'system_admin' } });
    
    if (!adminExists) {
      // Create default system admin user (not tied to any company)
      const defaultPassword = 'Admin@123';
      const hashedPassword = await bcrypt.hash(defaultPassword, 10);
      
      const admin = userRepo.create({
        email: 'admin@workpay.com',
        password: hashedPassword,
        name: 'System Administrator',
        role: 'system_admin',
        requirePasswordChange: true,
        isTemporaryPassword: true
      });
      
      await userRepo.save(admin);
      console.log('✅ Default system admin created successfully');
      console.log('📧 Email: admin@workpay.com');
      console.log('🔑 Password: Admin@123');
      console.log('⚠️  Please change password after first login');
    } else {
      console.log('ℹ️  System admin user already exists');
    }
  } catch (error) {
    console.error('❌ Error seeding admin:', error);
  }
}
