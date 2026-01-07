import bcrypt from 'bcrypt';
import { getRepository } from 'typeorm';
import { User } from '../entity/User';

export async function seedDefaultAdmin() {
  try {
    const userRepo = getRepository(User);
    
    // Check if any admin exists
    const adminExists = await userRepo.findOne({ where: { role: 'admin' } });
    
    if (!adminExists) {
      // Create default admin user
      const defaultPassword = 'Admin@123';
      const hashedPassword = await bcrypt.hash(defaultPassword, 10);
      
      const admin = userRepo.create({
        email: 'admin@workpay.com',
        password: hashedPassword,
        name: 'System Administrator',
        role: 'admin',
        requirePasswordChange: true
      });
      
      await userRepo.save(admin);
      console.log('✅ Default admin created successfully');
      console.log('📧 Email: admin@workpay.com');
      console.log('🔑 Password: Admin@123');
      console.log('⚠️  Please change password after first login');
    } else {
      console.log('ℹ️  Admin user already exists');
    }
  } catch (error) {
    console.error('❌ Error seeding admin:', error);
  }
}
