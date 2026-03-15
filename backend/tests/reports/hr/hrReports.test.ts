import request from 'supertest';
import app from '../../../src/index';

describe('HR Reports API', () => {
  it('should return headcount', async () => {
    const res = await request(app).get('/api/reports/hr/headcount').set('Authorization', 'Bearer testtoken');
    expect(res.statusCode).toBe(200);
    expect(res.body).toHaveProperty('headcount');
  });
  // Add similar tests for department-list, gender-diversity, attendance-summary, absenteeism-trends, leave-balances, turnover
});
