import nodemailer, { Transporter } from 'nodemailer';
import axios, { AxiosRequestConfig } from 'axios';

const httpsProxyAgentModule = require('https-proxy-agent');
const HttpsProxyAgent = httpsProxyAgentModule?.HttpsProxyAgent ?? httpsProxyAgentModule?.default ?? httpsProxyAgentModule;

const createHttpsProxyAgent = (proxyUrl: string) => {
  if (!HttpsProxyAgent || typeof HttpsProxyAgent !== 'function') {
    throw new Error('HttpsProxyAgent is not available or not constructable');
  }

  try {
    return new (HttpsProxyAgent as any)(proxyUrl);
  } catch (error: any) {
    if (typeof HttpsProxyAgent === 'function') {
      return (HttpsProxyAgent as any)(proxyUrl);
    }
    throw error;
  }
};

let transporter: Transporter | null = null;
let emailServiceReady = false;
let useBrevoAPI = false;
let brevoAPIKey = '';
let brevoProxyUrl = '';
let useGmail = false;

const androidPackageId = process.env.ANDROID_APP_PACKAGE_ID || 'com.workflex.employee.com';
const androidPlayStoreUrl = process.env.ANDROID_PLAYSTORE_URL || `https://play.google.com/store/apps/details?id=${androidPackageId}`;
// Use direct Play Store link for emails (more reliable than intent:// in email clients)
const androidAppLinkForEmail = androidPlayStoreUrl;
// Use intent URI for deep linking in other contexts
const androidAppLink = process.env.ANDROID_APP_LINK || `intent://#Intent;package=${androidPackageId};S.browser_fallback_url=${encodeURIComponent(androidPlayStoreUrl)};end`;

const getAndroidButtonHtml = (label: string) => `
  <a href="${androidAppLinkForEmail}" style="color: white; text-decoration: none; font-weight: bold; display: inline-block; padding: 12px 20px; background-color: #388e3c; border: 2px solid #388e3c; border-radius: 4px; font-size: 14px;">
    ${label}
  </a>
`;

export const initializeEmailService = async () => {
  const smtpHost = process.env.SMTP_HOST;
  const smtpPort = process.env.SMTP_PORT ? parseInt(process.env.SMTP_PORT) : 465;
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;
  const brevoKey = process.env.BREVO_API_KEY;
  const gmailUser = process.env.GMAIL_USER;
  const gmailAppPassword = process.env.GMAIL_APP_PASSWORD;

  console.log('[EMAIL_SERVICE] Checking configuration...');
  
  // Priority 1: Gmail SMTP (recommended for simplicity)
  if (gmailUser && gmailAppPassword) {
    console.log('[EMAIL_SERVICE] Using Gmail SMTP');
    console.log(`[EMAIL_SERVICE] GMAIL_USER: ${gmailUser}`);
    console.log(`[EMAIL_SERVICE] GMAIL_APP_PASSWORD: ✓`);
    
    try {
      transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: gmailUser,
          pass: gmailAppPassword
        },
        connectionTimeout: 10000,
        socketTimeout: 10000
      });

      console.log('[EMAIL_SERVICE] Testing Gmail SMTP connection...');
      await transporter.verify();
      emailServiceReady = true;
      useGmail = true;
      console.log('✅ Email service initialized with Gmail SMTP');
      return { type: 'gmail' };
    } catch (error: any) {
      console.error('❌ Gmail SMTP verification failed:', error.message);
      console.warn('⚠️  Make sure you are using an App Password, not your regular Gmail password');
      console.warn('⚠️  Enable 2FA and generate an App Password: https://myaccount.google.com/apppasswords');
      transporter = null;
      emailServiceReady = false;
      // Don't return null, continue to check other options
    }
  }
  
  // Priority 2: Check if using Brevo API
  if (brevoKey) {
    console.log('[EMAIL_SERVICE] Using Brevo API (recommended for PaaS platforms)');
    console.log(`[EMAIL_SERVICE] BREVO_API_KEY: ✓`);
    console.log(`[EMAIL_SERVICE] FROM_EMAIL: ${process.env.FROM_EMAIL ? '✓' : '✗ Missing'}`);
    
    if (!process.env.FROM_EMAIL) {
      console.warn('⚠️  FROM_EMAIL is required for Brevo API');
      emailServiceReady = false;
      return null;
    }

    useBrevoAPI = true;
    brevoAPIKey = brevoKey;
    brevoProxyUrl = process.env.BREVO_PROXY_URL || process.env.PROXY_URL || '';
    emailServiceReady = true;
    if (brevoProxyUrl) {
      console.log(`[EMAIL_SERVICE] Brevo outbound proxy configured: ${brevoProxyUrl}`);
    }
    console.log('✅ Email service initialized with Brevo API');
    return { type: 'brevo' };
  }

  // Fallback to SMTP
  console.log('[EMAIL_SERVICE] Using SMTP configuration');
  console.log(`[EMAIL_SERVICE] SMTP_HOST: ${smtpHost ? '✓' : '✗ Missing'}`);
  console.log(`[EMAIL_SERVICE] SMTP_PORT: ${smtpPort}`);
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
      secure: smtpPort === 465,
      auth: {
        user: smtpUser,
        pass: smtpPass
      },
      connectionTimeout: 5000,
      socketTimeout: 5000
    });

    console.log(`[EMAIL_SERVICE] Testing SMTP connection on port ${smtpPort} (5 second timeout)...`);
    
    const verifyPromise = transporter.verify();
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('SMTP verification timeout')), 5000)
    );

    try {
      await Promise.race([verifyPromise, timeoutPromise]);
      emailServiceReady = true;
      console.log('✅ Email service initialized with SMTP');
      return transporter;
    } catch (verifyError: any) {
      if (verifyError.message?.includes('timeout') || verifyError.code === 'ETIMEDOUT') {
        console.warn('⚠️  Email service verification timed out.');
        console.warn('Your hosting platform may not support outbound SMTP connections.');
        console.warn('Try: BREVO_API_KEY environment variable (recommended for hosted platforms)');
        emailServiceReady = false;
        transporter = null;
        return null;
      }
      throw verifyError;
    }
  } catch (error) {
    console.error('❌ Email service verification failed:', error);
    console.warn('⚠️  Continuing without email notifications');
    transporter = null;
    emailServiceReady = false;
    return null;
  }
};

export const isEmailServiceReady = () => emailServiceReady;

// Brevo API email sender
const sendEmailViaBrevo = async (to: string, subject: string, html: string): Promise<boolean> => {
  try {
    if (!brevoAPIKey || !process.env.FROM_EMAIL) {
      console.warn('[BREVO] API key or FROM_EMAIL not configured');
      return false;
    }

    console.log(`[BREVO] From: ${process.env.FROM_EMAIL}, To: ${to}`);
    console.log(`[BREVO] Subject: ${subject}`);

    const proxyUrl = brevoProxyUrl || process.env.BREVO_PROXY_URL || process.env.PROXY_URL;
    const axiosConfig: AxiosRequestConfig = {
      headers: {
        'api-key': brevoAPIKey,
        'Content-Type': 'application/json'
      },
      timeout: 5000
    };

    if (proxyUrl) {
      console.log(`[BREVO] Routing Brevo API requests through proxy: ${proxyUrl}`);
      try {
        axiosConfig.httpsAgent = createHttpsProxyAgent(proxyUrl);
        axiosConfig.proxy = false;
      } catch (agentError: any) {
        console.error('[BREVO] Failed to initialize proxy agent:', agentError.message);
        console.error('[BREVO] Sending request without explicit proxy agent');
      }
    }

    const response = await axios.post(
      'https://api.brevo.com/v3/smtp/email',
      {
        to: [{ email: to }],
        sender: {
          name: 'WorkFlex',
          email: process.env.FROM_EMAIL
        },
        subject,
        htmlContent: html
      },
      axiosConfig
    );

    console.log(`✅ Email sent via Brevo to ${to}`);
    console.log(`[BREVO] Response status: ${response.status}, Message ID: ${response.data?.messageId || 'N/A'}`);
    return true;
  } catch (error: any) {
    console.error(`❌ Brevo API error for ${to}:`);
    console.error(`   Status: ${error.response?.status}`);
    console.error(`   Data: ${JSON.stringify(error.response?.data)}`);
    console.error(`   Message: ${error.message}`);
    if (error.response?.data?.message) {
      console.error(`   Brevo Error: ${error.response.data.message}`);
    }
    if (error.response?.data?.errors) {
      console.error(`   Brevo Errors: ${JSON.stringify(error.response.data.errors)}`);
    }
    return false;
  }
};

export const sendEmail = async (to: string, subject: string, html: string) => {
  try {
    if (!emailServiceReady) {
      console.warn(`[EMAIL] Service not ready. Email to ${to} not sent.`);
      return false;
    }

    // Use Gmail SMTP if configured
    if (useGmail && transporter) {
      console.log(`[EMAIL] Sending via Gmail SMTP to ${to}`);
      const fromEmail = process.env.FROM_EMAIL || process.env.GMAIL_USER;
      await transporter.sendMail({
        from: {
          name: 'WorkFlex',
          address: fromEmail!
        },
        to,
        subject,
        html
      });
      console.log(`✅ Email sent via Gmail to ${to}`);
      return true;
    }

    // Use Brevo API if configured
    if (useBrevoAPI) {
      console.log(`[EMAIL] Sending via Brevo API to ${to}`);
      return await sendEmailViaBrevo(to, subject, html);
    }

    // Fall back to SMTP
    if (!transporter) {
      console.warn(`[EMAIL] Service not ready. Email to ${to} not sent.`);
      return false;
    }

    console.log(`[EMAIL] Attempting to send via SMTP to ${to}`);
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
  console.log(`[CLOCK_OUT_EMAIL] Sending clock-out reminder to ${employeeName} (${employeeEmail})`);
  const subject = `⏰ Clock-Out Reminder`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #d9534f;">Clock-Out Reminder</h2>
      <p>Hi <strong>${employeeName}</strong>,</p>
      <p>Kindly remember to clock out today.</p>
      <p style="background-color: #ffebee; padding: 10px; border-left: 4px solid #d9534f; text-align: center;">
        ${getAndroidButtonHtml('👉 Open WorkFlex Android App')}
      </p>
      <p style="font-size: 13px; color: #555; margin-top: 10px; text-align: center;">
        If the app is not installed, you will be taken to Google Play to download it.
      </p>
      <p style="color: #666; font-size: 12px; margin-top: 20px;">
        This is an automated notification from WorkFlex
      </p>
    </div>
  `;

  return sendEmail(employeeEmail, subject, html);
};

export const sendClockInReminderEmail = async (
  employeeName: string,
  employeeEmail: string,
  clockInTime: string,
  message: string
) => {
  console.log(`[CLOCK_IN_EMAIL] Sending clock-in reminder to ${employeeName} (${employeeEmail}) at ${clockInTime}`);
  const subject = `⏰ Clock-In Reminder`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #0275d8;">Clock-In Reminder</h2>
      <p>Hi <strong>${employeeName}</strong>,</p>
      <p>This is a friendly reminder to clock in at <strong>${clockInTime}</strong>.</p>
      <p><strong>${message}</strong></p>
      <p style="background-color: #e3f2fd; padding: 10px; border-left: 4px solid #0275d8; text-align: center;">
        ${getAndroidButtonHtml('👉 Open WorkFlex Android App')}
      </p>
      <p style="font-size: 13px; color: #555; margin-top: 10px; text-align: center;">
        If the app is not installed, you will be taken to Google Play to download it.
      </p>
      <p style="color: #666; font-size: 12px; margin-top: 20px;">
        This is an automated notification from WorkFlex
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
  const dashboardUrl = process.env.FRONTEND_DASHBOARD_URL || 'https://workflex.up.railway.app/dashboard';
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
      <p style="background-color: #e3f2fd; padding: 10px; border-left: 4px solid #1976d2; text-align: center;">
        <a href="${dashboardUrl}/leave" style="color: #1976d2; text-decoration: none; font-weight: bold; display: inline-block; padding: 10px 20px; background-color: white; border: 2px solid #1976d2; border-radius: 4px;">👉 Review & Approve Leave Request</a>
      </p>
      <p style="color: #666; font-size: 12px; margin-top: 20px;">
        This is an automated notification from WorkFlex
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
        This is an automated notification from WorkFlex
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
        This is an automated notification from WorkFlex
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
        This is an automated notification from WorkFlex
      </p>
    </div>
  `;

  return sendEmail(hrEmail, subject, html);
};

export const sendLeaveReminderEmail = async (
  employeeName: string,
  employeeEmail: string,
  leaveType: string,
  startDate: string
) => {
  console.log(`[LEAVE_EMAIL] Sending pre-leave reminder to ${employeeName} (${employeeEmail}) - ${leaveType} starting ${startDate}`);
  const subject = `🏖️ Your Leave Starts Tomorrow`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #1976d2;">Your Leave Starts Tomorrow</h2>
      <p>Hi <strong>${employeeName}</strong>,</p>
      <p>This is a reminder that your <strong>${leaveType}</strong> leave starts on <strong>${startDate}</strong>.</p>
      <p style="background-color: #e3f2fd; padding: 10px; border-left: 4px solid #1976d2;">
        ✓ Make sure to inform your team<br>
        ✓ Handover any pending tasks<br>
        ✓ Set your out-of-office status
      </p>
      <p>Enjoy your well-deserved time off!</p>
      <p style="text-align: center; margin-top: 15px;">
        ${getAndroidButtonHtml('👉 Open WorkFlex Android App')}
      </p>
      <p style="font-size: 13px; color: #555; margin-top: 10px; text-align: center;">
        If the app is not installed, you will be taken to Google Play to download it.
      </p>
      <p style="color: #666; font-size: 12px; margin-top: 20px;">
        This is an automated notification from WorkFlex
      </p>
    </div>
  `;

  return sendEmail(employeeEmail, subject, html);
};

export const sendReturnToWorkReminderEmail = async (
  employeeName: string,
  employeeEmail: string,
  leaveType: string
) => {
  console.log(`[LEAVE_EMAIL] Sending return-to-work reminder to ${employeeName} (${employeeEmail})`);
  const subject = `👋 Welcome Back! Time to Clock In`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #4caf50;">Welcome Back!</h2>
      <p>Hi <strong>${employeeName}</strong>,</p>
      <p>We hope you had a great time during your <strong>${leaveType}</strong> leave!</p>
      <p style="background-color: #e8f5e9; padding: 10px; border-left: 4px solid #4caf50;">
        <strong>Today is your first day back.</strong> Don't forget to clock in when you arrive!
      </p>
      <p style="text-align: center; margin-top: 15px;">
        ${getAndroidButtonHtml('👉 Open WorkFlex Android App to Clock In')}
      </p>
      <p style="font-size: 13px; color: #555; margin-top: 10px; text-align: center;">
        If the app is not installed, you will be taken to Google Play to download it.
      </p>
      <p style="color: #666; font-size: 12px; margin-top: 20px;">
        This is an automated notification from WorkFlex
      </p>
    </div>
  `;

  return sendEmail(employeeEmail, subject, html);
};

export const sendLeavePendingReminderEmail = async (
  employeeName: string,
  employeeEmail: string,
  leaveType: string,
  daysWaiting: number
) => {
  console.log(`[LEAVE_EMAIL] Sending pending leave reminder to ${employeeName} (${employeeEmail}) - waiting ${daysWaiting} days`);
  const subject = `⏳ Pending Leave Request - Action Required`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #ff9800;">Pending Leave Request</h2>
      <p>Hi <strong>${employeeName}</strong>,</p>
      <p>Your <strong>${leaveType}</strong> leave request has been pending for <strong>${daysWaiting} days</strong> and is awaiting HR approval.</p>
      <p style="background-color: #fff3e0; padding: 10px; border-left: 4px solid #ff9800;">
        <strong>Next Step:</strong> Check with your HR department or resend your request if necessary.
      </p>
      <p style="text-align: center; margin-top: 15px;">
        ${getAndroidButtonHtml('👉 Open WorkFlex Android App')}
      </p>
      <p style="font-size: 13px; color: #555; margin-top: 10px; text-align: center;">
        If the app is not installed, you will be taken to Google Play to download it.
      </p>
      <p style="color: #666; font-size: 12px; margin-top: 20px;">
        This is an automated notification from WorkFlex
      </p>
    </div>
  `;

  return sendEmail(employeeEmail, subject, html);
};

/**
 * Send payslip processed notification to employee
 */
/**
 * Send login credentials to newly created employee or after password reset
 */
export const sendLoginCredentialsEmail = async (
  employeeName: string,
  employeeEmail: string,
  temporaryPassword: string,
  isPasswordReset: boolean = false,
  role: string = 'employee'
) => {
  console.log(`[CREDENTIALS_EMAIL] Sending login credentials to ${employeeName} (${employeeEmail})${isPasswordReset ? ' - Password Reset' : ' - New Account'}`);
  
  const subject = isPasswordReset 
    ? `🔐 Your WorkFlex Password Has Been Reset`
    : `👋 Welcome to WorkFlex - Your Login Credentials`;
  
  const frontendUrl = process.env.FRONTEND_URL || process.env.FRONTEND_APP_URL;
  const webUrl = frontendUrl ? `${frontendUrl}/login` : 'https://workflex.up.railway.app/login';
  const actionText = isPasswordReset ? 'Log In with New Password' : 'Get Started';
  const isEmployee = role === 'employee';

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <div style="background-color: #1976d2; padding: 20px; text-align: center; border-radius: 8px 8px 0 0;">
        <h1 style="color: white; margin: 0; font-size: 24px;">WorkFlex</h1>
      </div>
      
      <div style="background-color: #f5f5f5; padding: 20px; border-radius: 0 0 8px 8px;">
        ${isPasswordReset 
          ? `<h2 style="color: #1976d2; margin-top: 0;">Password Reset Confirmation</h2>
             <p>Hi <strong>${employeeName}</strong>,</p>
             <p>Your WorkFlex password has been reset by your HR administrator. You can now log in with your new credentials below.</p>`
          : `<h2 style="color: #1976d2; margin-top: 0;">Welcome to WorkFlex!</h2>
             <p>Hi <strong>${employeeName}</strong>,</p>
             <p>Your account has been created successfully. Here are your login credentials to get started:</p>`
        }
        
        <div style="background-color: white; padding: 15px; border-radius: 4px; border: 1px solid #ddd; margin: 20px 0;">
          <table style="width: 100%; border-collapse: collapse;">
            <tr style="background-color: #f9f9f9;">
              <td style="padding: 10px; border: 1px solid #eee; font-weight: bold; width: 40%;">Email/Username:</td>
              <td style="padding: 10px; border: 1px solid #eee; font-family: monospace; color: #1976d2;"><strong>${employeeEmail}</strong></td>
            </tr>
            <tr>
              <td style="padding: 10px; border: 1px solid #eee; font-weight: bold;">Temporary Password:</td>
              <td style="padding: 10px; border: 1px solid #eee; font-family: monospace; color: #d9534f;"><strong>${temporaryPassword}</strong></td>
            </tr>
          </table>
        </div>
        
        <p style="background-color: #e3f2fd; padding: 12px; border-left: 4px solid #1976d2; border-radius: 4px; margin: 15px 0;">
          <strong>⚠️ Important:</strong> Please change your temporary password on your first login. You will be prompted to do so.
        </p>
        
        <div style="text-align: center; margin: 20px 0;">
          <p style="margin-bottom: 10px; font-weight: bold; color: #333;">📲 Choose how to access WorkFlex:</p>
          <div style="display: flex; gap: 10px; justify-content: center; flex-wrap: wrap;">
            ${!isEmployee ? `<a href="${webUrl}" style="color: white; text-decoration: none; font-weight: bold; display: inline-block; padding: 12px 20px; background-color: #1976d2; border: 2px solid #1976d2; border-radius: 4px; font-size: 14px;">
              💻 Web App
            </a>` : ''}
            ${getAndroidButtonHtml(isPasswordReset ? '📱 Open Android App' : '📱 Install or Open Android App')}
          </div>
        </div>
        
        <p style="font-size: 13px; color: #555; margin-top: 10px; text-align: center;">
          ${isEmployee ? 'Tap the button to open the WorkFlex Android app, or install it from Google Play if needed.' : 'If the app is not installed, you will be taken to Google Play to download it.'}
        </p>
        
        <div style="background-color: #fff3e0; padding: 12px; border-radius: 4px; margin-top: 20px; border-left: 4px solid #ff9800;">
          <p style="margin: 0; color: #333;"><strong>Next Steps:</strong></p>
          <ul style="margin: 5px 0 0 20px; padding: 0;">
            <li>Log in with your email and temporary password</li>
            <li>Change your password to something secure</li>
            <li>Complete your profile information if needed</li>
            <li>Start using WorkFlex!</li>
          </ul>
        </div>
        
        <p style="color: #666; font-size: 12px; margin-top: 20px; border-top: 1px solid #ddd; padding-top: 10px;">
          If you did not request this account or have any questions, please contact your HR department immediately.
        </p>
        
        <p style="color: #999; font-size: 11px; margin-top: 10px;">
          This is an automated notification from WorkFlex. Please do not reply to this email.
        </p>
      </div>
    </div>
  `;

  return sendEmail(employeeEmail, subject, html);
};

export const sendAccountActivationEmail = async (
  name: string,
  email: string,
  actionUrl: string,
  purpose: 'activation' | 'password_reset'
) => {
  const safeName = name.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[character] || character));
  const safeActionUrl = actionUrl.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  const activation = purpose === 'activation';
  const subject = activation
    ? 'Activate your WorkFlex account'
    : 'Reset your WorkFlex password';
  const actionLabel = activation ? 'Activate account' : 'Set a new password';

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2>${actionLabel}</h2>
      <p>Hello ${safeName},</p>
      <p>${activation
        ? 'Your WorkFlex account is ready. Use the secure link below to activate it and create your password.'
        : 'A password reset was requested for your WorkFlex account. Use the secure link below to choose a new password.'}</p>
      <p><a href="${safeActionUrl}">${actionLabel}</a></p>
      <p>This link expires in one hour and can only be used once. If you did not request this, you can ignore this message.</p>
    </div>
  `;

  return sendEmail(email, subject, html);
};

export const sendPasswordChangedEmail = async (
  employeeName: string,
  employeeEmail: string
) => {
  console.log(`[AUTH_EMAIL] Sending password change notification to ${employeeName} (${employeeEmail})`);
  const subject = `🔐 Your WorkFlex Password Has Been Changed`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #1976d2;">Password Changed Successfully</h2>
      <p>Hi <strong>${employeeName}</strong>,</p>
      <p>This is to confirm that your WorkFlex account password has been successfully changed.</p>
      <div style="background-color: #f5f5f5; padding: 15px; border-left: 4px solid #1976d2; margin: 20px 0;">
        <p style="margin: 0;"><strong>Security Note:</strong> If you did not make this change, please contact your HR department immediately to secure your account.</p>
      </div>
      <p style="color: #666; font-size: 12px; margin-top: 20px;">
        This is an automated notification from WorkFlex
      </p>
    </div>
  `;

  return sendEmail(employeeEmail, subject, html);
};

export const sendPayslipNotificationEmail = async (
  employeeName: string,
  employeeEmail: string,
  payPeriod: string,
  netSalary: string,
  pdfPassword: string,
  dashboardUrl: string = process.env.FRONTEND_DASHBOARD_URL || process.env.FRONTEND_URL || (process.env.FRONTEND_APP_URL ? `${process.env.FRONTEND_APP_URL}/dashboard` : 'http://localhost:3000/dashboard')
) => {
  console.log(`[PAYSLIP_EMAIL] Sending payslip notification to ${employeeName} (${employeeEmail}) - ${payPeriod}`);
  const subject = `💰 Your Payslip for ${payPeriod} is Ready`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #4caf50;">Payslip Available</h2>
      <p>Hi <strong>${employeeName}</strong>,</p>
      <p>Your payslip for <strong>${payPeriod}</strong> has been processed and is now available to view.</p>
      <table style="width: 100%; margin: 20px 0; border-collapse: collapse;">
        <tr style="background-color: #f5f5f5;">
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>Pay Period:</strong></td>
          <td style="padding: 10px; border: 1px solid #ddd;">${payPeriod}</td>
        </tr>
        <tr>
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>Net Salary:</strong></td>
          <td style="padding: 10px; border: 1px solid #ddd; color: #4caf50; font-weight: bold;">${netSalary}</td>
        </tr>
      </table>
      <div style="background-color: #fff3cd; padding: 15px; border-left: 4px solid #ffc107; margin: 20px 0; border-radius: 4px;">
        <p style="margin: 0 0 10px 0;"><strong>🔐 PDF Password Protection</strong></p>
        <p style="margin: 0 0 5px 0;">Your payslip PDF is password-protected for security.</p>
        <p style="margin: 0 0 5px 0;"><strong>To open the PDF, use the last 5 digits of your bank account number as the password.</strong></p>
        <p style="margin: 10px 0 0 0; font-size: 12px; color: #856404;">⚠️ If you have trouble opening the PDF, please contact HR.</p>
      </div>
      <p style="background-color: #e8f5e9; padding: 15px; border-left: 4px solid #4caf50; margin: 20px 0;">
        <strong>📄 View Your Payslip:</strong><br/>
        Click the button below to view and download your detailed payslip.
      </p>
      <p style="text-align: center; margin: 30px 0;">
        <a href="${dashboardUrl}/employee/payslips" style="color: #fff; text-decoration: none; font-weight: bold; display: inline-block; padding: 12px 24px; background-color: #4caf50; border-radius: 4px; font-size: 16px;">📥 View Payslip</a>
      </p>
      <p style="color: #666; font-size: 12px; margin-top: 20px;">
        This is an automated notification from WorkFlex. If you have any questions about your payslip, please contact your HR department.
      </p>
    </div>
  `;

  return sendEmail(employeeEmail, subject, html);
};

export const sendLeaveRecalledEmail = async (
  employeeName: string,
  employeeEmail: string,
  leaveType: string,
  startDate: string,
  endDate: string,
  reason?: string
) => {
  console.log(`[LEAVE_EMAIL] Sending leave RECALLED notification to ${employeeName} (${employeeEmail}) - ${leaveType}${reason ? ` - Reason: ${reason}` : ''}`);
  const subject = `⚠️ Leave Request Recalled - ${leaveType}`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #ff9800;">Leave Request Recalled</h2>
      <p>Hi <strong>${employeeName}</strong>,</p>
      <p>Your approved leave request has been <strong>recalled</strong> and terminated.</p>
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
      <p style="background-color: #ffe0b2; padding: 10px; border-left: 4px solid #ff9800;">
        Your approved leave days have been refunded to your leave balance. Please contact your HR department if you have any questions.
      </p>
      <p style="color: #666; font-size: 12px; margin-top: 20px;">
        This is an automated notification from WorkFlex
      </p>
    </div>
  `;

  return sendEmail(employeeEmail, subject, html);
};

export const sendLeaveEditedEmail = async (
  employeeName: string,
  employeeEmail: string,
  leaveType: string,
  startDate: string,
  endDate: string,
  originalDays: number,
  newDays: number,
  reason?: string
) => {
  console.log(`[LEAVE_EMAIL] Sending leave EDITED notification to ${employeeName} (${employeeEmail}) - ${leaveType}${reason ? ` - Reason: ${reason}` : ''}`);
  const subject = `📝 Leave Request Updated - ${leaveType}`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #2196f3;">Leave Request Updated</h2>
      <p>Hi <strong>${employeeName}</strong>,</p>
      <p>Your approved leave request has been <strong>modified</strong>.</p>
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
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>Originally Approved:</strong></td>
          <td style="padding: 10px; border: 1px solid #ddd;">${originalDays} days</td>
        </tr>
        <tr style="background-color: #f5f5f5;">
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>Updated Approval:</strong></td>
          <td style="padding: 10px; border: 1px solid #ddd; color: #2196f3; font-weight: bold;">${newDays} days</td>
        </tr>
        ${reason ? `
        <tr>
          <td style="padding: 10px; border: 1px solid #ddd;"><strong>Reason:</strong></td>
          <td style="padding: 10px; border: 1px solid #ddd;">${reason}</td>
        </tr>
        ` : ''}
      </table>
      <p style="background-color: #e3f2fd; padding: 10px; border-left: 4px solid #2196f3;">
        ${newDays > originalDays 
          ? `Your leave approval has been increased by ${newDays - originalDays} day(s).`
          : `Your leave approval has been reduced by ${originalDays - newDays} day(s). The difference has been refunded to your leave balance.`
        }
      </p>
      <p style="color: #666; font-size: 12px; margin-top: 20px;">
        This is an automated notification from WorkFlex
      </p>
    </div>
  `;

  return sendEmail(employeeEmail, subject, html);
};
