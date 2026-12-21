const sgMail = require("@sendgrid/mail");
const { isEmail } = require("validator");
const AppError = require("./AppError");

const defaultSender = "orouk006@gmail.com";

if (process.env.SENDGRID_API_KEY) {
  sgMail.setApiKey(process.env.SENDGRID_API_KEY);
}

exports.sendEmail = async (emailObj, { accountEmailChange = false } = {}) => {
  try {
    if (!process.env.SENDGRID_API_KEY) {
      throw new AppError("SendGrid API key is not configured", 500);
    }

    const from = process.env.SENDGRID_FROM_EMAIL?.trim() || defaultSender;
    if (!isEmail(from)) throw new AppError("SendGrid sender email is invalid", 500);

    const msg = {
      to: emailObj.to,
      from,
      subject: emailObj.subject,
      text: emailObj.text,
    };

    await sgMail.send(msg);
  } catch (error) {
    if (error.response) {
      console.error(accountEmailChange
        ? "ACCOUNT_EMAIL_CHANGE_MAIL_PROVIDER_FAILED"
        : "PASSWORD_RECOVERY_MAIL_PROVIDER_FAILED");
    }

    if (error.isOperational) {
      throw error;
    }

    throw new AppError(error.message, 500);
  }
};
