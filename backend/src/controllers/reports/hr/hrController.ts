import { Request, Response } from 'express';
import { getRepository, In, MoreThanOrEqual } from 'typeorm';
import { User } from '../../../entity/User';
import { Department } from '../../../entity/Department';
import { AttendanceRecord } from '../../../entity/AttendanceRecord';
import { LeaveRequest } from '../../../entity/LeaveRequest';

// Extend Express Request type to include user
interface AuthRequest extends Request {
  user: { companyId: number };
}

// 1. Headcount
export async function getHeadcount(req: Request, res: Response) {
  const companyId = (req as AuthRequest).user.companyId;
  const count = await getRepository(User).count({ where: { companyId, isActive: true } });
  res.json({ headcount: count });
}

// 2. Department List
export async function getDepartmentList(req: Request, res: Response) {
  const companyId = (req as AuthRequest).user.companyId;
  const departments = await getRepository(Department).find({ where: { companyId } });
  res.json({ departments });
}

// 3. Gender Diversity
export async function getGenderDiversity(req: Request, res: Response) {
  const companyId = (req as AuthRequest).user.companyId;
  // Assuming gender is stored in a custom field or as part of profile, fallback to 'unspecified'
  const users = await getRepository(User).find({ where: { companyId, isActive: true } });
  // If gender is not present, all will be 'unspecified'
  const genderCounts = users.reduce((acc, user) => {
    // @ts-ignore
    const gender = user.gender || 'unspecified';
    acc[gender] = (acc[gender] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);
  res.json({ genderDiversity: genderCounts });
}

// 4. Attendance Summary
export async function getAttendanceSummary(req: Request, res: Response) {
  const companyId = (req as AuthRequest).user.companyId;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  // Find all attendance records for today for users in this company
  const users = await getRepository(User).find({ where: { companyId, isActive: true } });
  const userIds = users.map(u => u.id);
  const records = await getRepository(AttendanceRecord).find({
    where: {
      user: In(userIds.length > 0 ? userIds : [0]),
      timestamp_in: MoreThanOrEqual(today)
    },
    relations: ['user'],
  });
  res.json({ attendanceToday: records.length });
}

// 5. Absenteeism Trends (last 30 days)
export async function getAbsenteeismTrends(req: Request, res: Response) {
  const companyId = (req as AuthRequest).user.companyId;
  const start = new Date();
  start.setDate(start.getDate() - 30);
  const users = await getRepository(User).find({ where: { companyId, isActive: true } });
  const userIds = users.map(u => u.id);
  const records = await getRepository(AttendanceRecord).find({
    where: {
      user: In(userIds.length > 0 ? userIds : [0]),
      timestamp_in: MoreThanOrEqual(start)
    },
    relations: ['user'],
  });
  // Group by day
  const trends: Record<string, number> = {};
  records.forEach(r => {
    const day = r.timestamp_in.toISOString().slice(0, 10);
    trends[day] = (trends[day] || 0) + 1;
  });
  res.json({ absenteeismTrends: trends });
}

// 6. Leave Balances
export async function getLeaveBalances(req: Request, res: Response) {
  const companyId = (req as AuthRequest).user.companyId;
  const users = await getRepository(User).find({ where: { companyId, isActive: true } });
  const userIds = users.map(u => u.id);
  const leaves = await getRepository(LeaveRequest).find({
    where: {
      employee: In(userIds.length > 0 ? userIds : [0]),
      status: 'Approved'
    },
    relations: ['employee'],
  });
  // Group by employee
  const balances: Record<string, number> = {};
  leaves.forEach(l => {
    const emp = l.employee?.id;
    if (emp) balances[emp] = (balances[emp] || 0) + 1;
  });
  res.json({ leaveBalances: balances });
}

// 7. Turnover (last 12 months)
export async function getTurnover(req: Request, res: Response) {
  const companyId = (req as AuthRequest).user.companyId;
  const start = new Date();
  start.setMonth(start.getMonth() - 12);
  // Assuming User has a 'terminationDate' field
  // Only run turnover if terminationDate exists on User
  let turnover = 0;
  const userRepo = getRepository(User);
  const userMeta = userRepo.metadata;
  if (userMeta.findColumnWithPropertyName('terminationDate')) {
    const users = await userRepo.find({
      where: {
        companyId,
        // @ts-ignore
        terminationDate: MoreThanOrEqual(start)
      },
    });
    turnover = users.length;
  }
  res.json({ turnover });
}
