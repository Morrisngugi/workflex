import { Router } from 'express';
import { getRepository } from 'typeorm';
import { User } from '../entity/User';
import { LeaveRequest } from '../entity/LeaveRequest';
import { authenticateJWT } from '../middleware/auth';

const router = Router();

// Create leave request (Employee only)
router.post('/leave-requests', authenticateJWT, async (req, res) => {
  try {
    const { type, startDate, endDate, reason } = req.body;
    
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'employee') {
      return res.status(403).json({ message: 'Access denied. Employee only.' });
    }
    
    if (!type || !startDate || !endDate || !reason) {
      return res.status(400).json({ message: 'Missing required fields' });
    }
    
    // Validate dates
    const start = new Date(startDate);
    const end = new Date(endDate);
    if (end < start) {
      return res.status(400).json({ message: 'End date must be after start date' });
    }
    
    const leaveRequestRepo = getRepository(LeaveRequest);
    const leaveRequest = leaveRequestRepo.create({
      employee: requestUser,
      type,
      start_date: start,
      end_date: end,
      reason,
      status: 'Pending'
    });
    
    await leaveRequestRepo.save(leaveRequest);
    
    res.status(201).json({ 
      message: 'Leave request submitted successfully',
      leaveRequest: {
        id: leaveRequest.id,
        type: leaveRequest.type,
        startDate: leaveRequest.start_date,
        endDate: leaveRequest.end_date,
        status: leaveRequest.status
      }
    });
  } catch (error) {
    console.error('Error creating leave request:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get employee's own leave requests
router.get('/leave-requests', authenticateJWT, async (req, res) => {
  try {
    const requestUser = await getRepository(User).findOne({ where: { id: (req as any).user.id } });
    if (!requestUser || requestUser.role !== 'employee') {
      return res.status(403).json({ message: 'Access denied. Employee only.' });
    }
    
    const leaveRequests = await getRepository(LeaveRequest)
      .createQueryBuilder('leave')
      .where('leave.employeeId = :employeeId', { employeeId: requestUser.id })
      .orderBy('leave.createdAt', 'DESC')
      .getMany();
    
    const formattedRequests = leaveRequests.map(leave => ({
      id: leave.id,
      leaveType: leave.type,
      startDate: leave.start_date,
      endDate: leave.end_date,
      days: Math.ceil((new Date(leave.end_date).getTime() - new Date(leave.start_date).getTime()) / (1000 * 60 * 60 * 24)) + 1,
      reason: leave.reason,
      status: leave.status,
      createdAt: leave.createdAt
    }));
    
    res.json({ leaveRequests: formattedRequests });
  } catch (error) {
    console.error('Error fetching leave requests:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;
