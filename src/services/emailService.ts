import nodemailer from 'nodemailer';

let transporter: nodemailer.Transporter | null = null;
let emailServiceReady = false;

export const initializeEmailService = async () => {
  const smtpHost = process.env.SMTP_HOST;
  const smtpPort = process.env.SMTP_PORT ? parseInt(process.env.SMTP_PORT) : 587;
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;

  console.log('[EMAIL_SERVICE] Checking configuration...');
  console.log(`[EMAIL_SERVICE] SMTP_HOST: ${smtpHost ? '✓' : '✗ Missing'}`);
  console.log(`[EMAIL_SERVICE] SMTP_USER: ${smtpUser ? '✓' : '✗ Missing'}`);
  console.log(`[EMAIL_SERVICE] SMTP_PASS: ${smtpPass ? '✓' : '✗ Missing'}`);
  console.log(`[EMAIL_SERVICE] FROM_EMAIL: ${process.env.FROM_EMAIL ? '✓' : 'Using SMTP_USER'}`);

  if (!smtpHost || !smtpUser || !smtpPass) {
    console.warn('⚠️  Email service not configured. Notifications will be disabled.');
    console.warn('Add these to your .env: SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, FROM_EMAIL');
    emailServiceReady = false;
    return null;
  }

  try {
    transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465, // true for 465, false for other ports
      auth: {
        user: smtpUser,
        pass: smtpPass
      }
    });

    console.log('[EMAIL_SERVICE] Testing SMTP connection...');
    await transporter.verify();
    emailServiceReady = true;
    console.log('✅ Email service initialized successfully');
    return transporter;
  } catch (error) {
    console.error('❌ Email service verification failed:', error);
    console.error('Please check your SMTP credentials and server settings');
    transporter = null;
    emailServiceReady = false;
    return null;
  }
};

export const isEmailServiceReady = () => emailServiceReady;

export const sendEmail = async (to: string, subject: string, html: string) => {
  try {
    if (!transporter || !emailServiceReady) {
      console.warn(`[EMAIL] Service not ready. Email to ${to} not sent.`);
      return false;
    }

    console.log(`[EMAIL] Attempting to send "${subject}" to ${to}`);
    await transporter.sendMail({
      from: process.env.FROM_EMAIL || process.env.SMTP_USER,
      to,
      subject,
      html
    });

    console.log(`✅ Email sent to ${to}`);
    return true;
  } catch (error) {
    console.error(`❌ Failed to send email to ${to}:`, error);
    return false;
  }
};

export const sendClockOutReminderEmail = async (
  employeeName: string,
  employeeEmail: string,
  hoursLate: number,
  expectedClockOutTime: string
) => {
  const subject = `⏰ Clock-Out Reminder - ${employeeName}`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #d9534f;">Clock-Out Reminder</h2>
      <p>Hi,</p>
      <p><strong>${employeeName}</strong> has not clocked out.</p>
      <ul>
        <li><strong>Expected Clock-Out Time:</strong> ${expectedClockOutTime}</li>
        <li><strong>Time Overdue:</strong> ${hoursLate} hour(s)</li>
      </ul>
      <p style="background-color: #f5f5f5; padding: 10px; border-left: 4px solid #d9534f;">
        Please contact the employee to ensure they clock out properly.
      </p>
      <p style="color: #666; font-size: 12px; margin-top: 20px;">
        This is an automated notification from WorkPay
      </p>
    </div>
  `;

  return sendEmail(employeeEmail, subject, html);
};

export const sendClockInReminderEmail = async (
  employeeName: string,
  employeeEmail: string,
  checkInTime: string,
  minutesOverdue: number
) => {
  const subject = `📱 Clock-In Reminder - ${employeeName}`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #0275d8;">Pending Clock-Out</h2>
      <p>Hi <strong>${employeeName}</strong>,</p>
      <p>You checked in but have not clocked out yet.</p>
      <ul>
        <li><strong>Clock-In Time:</strong> ${checkInTime}</li>
        <li><strong>Time Elapsed:</strong> ${minutesOverdue} minutes</li>
      </ul>
      <p style="background-color: #f5f5f5; padding: 10px; border-left: 4px solid #0275d8;">
        Please remember to clock out when you finish work to maintain accurate attendance records.
      </p>
      <p style="color: #666; font-size: 12px; margin-top: 20px;">
        This is an automated notification from WorkPay
      </p>
    </div>
  `;

  return sendEmail(employeeEmail, subject, html);
};

export const sendLeaveApplicationEmail = async (
  employeeName: string,
  hrEmail: string,
  leaveType: string,
  startDate: string,
  endDate: string,
  days: number,
  reason: string
) => {
  console.log(`[LEAVE_EMAIL] Sending leave application notification for ${employeeName} (${leaveType}) to HR: ${hrEmail}`);
  const subject = `🏖️ Leave Application Received - ${employeeName}`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #1976d2;">New Leave Application</h2>
      <p>Hi,</p>
      <p><strong>${employeeName}</strong> has submitted a leave request for your review.</p>
      <table style="width: 100%; margin: 20px 0; border-collapse: collapse;">
        <tr style="background-color: #f5f5f5;">
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>Employee:</strong></td>
          <td style="padding: 10px; border: 1px solid #ddd;">${employeeName}</td>
        </tr>
        <tr>
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>Leave Type:</strong></td>
          <td style="padding: 10px; border: 1px solid #ddd;">${leaveType}</td>
        </tr>
        <tr style="background-color: #f5f5f5;">
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>From Date:</strong></td>
          <td style="padding: 10px; border: 1px solid #ddd;">${startDate}</td>
        </tr>
        <tr>
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>To Date:</strong></td>
          <td style="padding: 10px; border: 1px solid #ddd;">${endDate}</td>
        </tr>
        <tr style="background-color: #f5f5f5;">
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>Number of Days:</strong></td>
          <td style="padding: 10px; border: 1px solid #ddd;">${days}</td>
        </tr>
        <tr>
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>Reason:</strong></td>
          <td style="padding: 10px; border: 1px solid #ddd;">${reason || 'Not provided'}</td>
        </tr>
      </table>
      <p style="background-color: #e3f2fd; padding: 10px; border-left: 4px solid #1976d2;">
        Please log in to WorkPay to review and approve/reject this leave request.
      </p>
      <p style="color: #666; font-size: 12px; margin-top: 20px;">
        This is an automated notification from WorkPay
      </p>
    </div>
  `;

  return sendEmail(hrEmail, subject, html);
};

export const sendLeaveApprovedEmail = async (
  employeeName: string,
  employeeEmail: string,
  leaveType: string,
  startDate: string,
  endDate: string,
  days: number
) => {
  console.log(`[LEAVE_EMAIL] Sending leave APPROVED notification to ${employeeName} (${employeeEmail}) - ${leaveType}`);
  const subject = `✅ Leave Request Approved - ${leaveType}`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #4caf50;">Leave Request Approved</h2>
      <p>Hi <strong>${employeeName}</strong>,</p>
      <p>Your leave request has been <strong>approved</strong>.</p>
      <table style="width: 100%; margin: 20px 0; border-collapse: collapse;">
        <tr style="background-color: #f5f5f5;">
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>Leave Type:</strong></td>
          <td style="padding: 10px; border: 1px solid #ddd;">${leaveType}</td>
        </tr>
        <tr>
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>From Date:</strong></td>
          <td style="padding: 10px; border: 1px solid #ddd;">${startDate}</td>
        </tr>
        <tr style="background-color: #f5f5f5;">
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>To Date:</strong></td>
          <td style="padding: 10px; border: 1px solid #ddd;">${endDate}</td>
        </tr>
        <tr>
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>Number of Days:</strong></td>
          <td style="padding: 10px; border: 1px solid #ddd;">${days}</td>
        </tr>
      </table>
      <p style="background-color: #e8f5e9; padding: 10px; border-left: 4px solid #4caf50;">
        Enjoy your time off! Please ensure to check in properly on your return date.
      </p>
      <p style="color: #666; font-size: 12px; margin-top: 20px;">
        This is an automated notification from WorkPay
      </p>
    </div>
  `;

  return sendEmail(employeeEmail, subject, html);
};

export const sendLeaveRejectedEmail = async (
  employeeName: string,
  employeeEmail: string,
  leaveType: string,
  startDate: string,
  endDate: string,
  reason?: string
) => {
  console.log(`[LEAVE_EMAIL] Sending leave REJECTED notification to ${employeeName} (${employeeEmail}) - ${leaveType}${reason ? ` - Reason: ${reason}` : ''}`);
  const subject = `❌ Leave Request Rejected - ${leaveType}`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #f44336;">Leave Request Rejected</h2>
      <p>Hi <strong>${employeeName}</strong>,</p>
      <p>Unfortunately, your leave request has been <strong>rejected</strong>.</p>
      <table style="width: 100%; margin: 20px 0; border-collapse: collapse;">
        <tr style="background-color: #f5f5f5;">
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>Leave Type:</strong></td>
          <td style="padding: 10px; border: 1px solid #ddd;">${leaveType}</td>
        </tr>
        <tr>
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>From Date:</strong></td>
          <td style="padding: 10px; border: 1px solid #ddd;">${startDate}</td>
        </tr>
        <tr style="background-color: #f5f5f5;">
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>To Date:</strong></td>
          <td style="padding: 10px; border: 1px solid #ddd;">${endDate}</td>
        </tr>
        ${reason ? `
        <tr>
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>Reason:</strong></td>
          <td style="padding: 10px; border: 1px solid #ddd;">${reason}</td>
        </tr>
        ` : ''}
      </table>
      <p style="background-color: #ffebee; padding: 10px; border-left: 4px solid #f44336;">
        Please contact your HR department if you have any questions about this decision.
      </p>
      <p style="color: #666; font-size: 12px; margin-top: 20px;">
        This is an automated notification from WorkPay
      </p>
    </div>
  `;

  return sendEmail(employeeEmail, subject, html);
};

export const sendLeaveStatusUpdateToHREmail = async (
  hrEmail: string,
  employeeName: string,
  leaveType: string,
  startDate: string,
  endDate: string,
  status: 'Approved' | 'Rejected',
  reason?: string
) => {
  console.log(`[LEAVE_EMAIL] Sending leave status update to HR (${hrEmail}) - ${employeeName} ${status} for ${leaveType}`);
  const subject = `📋 Leave Request ${status} - ${employeeName}`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: ${status === 'Approved' ? '#4caf50' : '#f44336'};">Leave Request ${status}</h2>
      <p>Hi,</p>
      <p>A leave request from <strong>${employeeName}</strong> has been <strong>${status}</strong>.</p>
      <table style="width: 100%; margin: 20px 0; border-collapse: collapse;">
        <tr style="background-color: #f5f5f5;">
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>Employee:</strong></td>
          <td style="padding: 10px; border: 1px solid #ddd;">${employeeName}</td>
        </tr>
        <tr>
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>Leave Type:</strong></td>
          <td style="padding: 10px; border: 1px solid #ddd;">${leaveType}</td>
        </tr>
        <tr style="background-color: #f5f5f5;">
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>From Date:</strong></td>
          <td style="padding: 10px; border: 1px solid #ddd;">${startDate}</td>
        </tr>
        <tr>
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>To Date:</strong></td>
          <td style="padding: 10px; border: 1px solid #ddd;">${endDate}</td>
        </tr>
        <tr style="background-color: #f5f5f5;">
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>Status:</strong></td>
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>${status}</strong></td>
        </tr>
        ${reason ? `
        <tr>
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>Note:</strong></td>
          <td style="padding: 10px; border: 1px solid #ddd;">${reason}</td>
        </tr>
        ` : ''}
      </table>
      <p style="color: #666; font-size: 12px; margin-top: 20px;">
        This is an automated notification from WorkPay
      </p>
    </div>
  `;

  return sendEmail(hrEmail, subject, html);
};
