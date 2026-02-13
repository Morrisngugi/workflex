import nodemailer from 'nodemailer';

let transporter: nodemailer.Transporter;

export const initializeEmailService = async () => {
  const smtpHost = process.env.SMTP_HOST;
  const smtpPort = process.env.SMTP_PORT ? parseInt(process.env.SMTP_PORT) : 587;
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;

  if (!smtpHost || !smtpUser || !smtpPass) {
    console.warn('⚠️  Email service not configured. Notifications will be disabled.');
    return null;
  }

  transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpPort === 465, // true for 465, false for other ports
    auth: {
      user: smtpUser,
      pass: smtpPass
    }
  });

  // Verify connection
  try {
    await transporter.verify();
    console.log('✅ Email service initialized successfully');
  } catch (error) {
    console.error('❌ Email service verification failed:', error);
    return null;
  }

  return transporter;
};

export const sendEmail = async (to: string, subject: string, html: string) => {
  try {
    if (!transporter) {
      console.warn('Email service not initialized');
      return false;
    }

    await transporter.sendMail({
      from: process.env.FROM_EMAIL || process.env.SMTP_USER,
      to,
      subject,
      html
    });

    console.log(`✅ Email sent to ${to}`);
    return true;
  } catch (error) {
    console.error('❌ Failed to send email:', error);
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
