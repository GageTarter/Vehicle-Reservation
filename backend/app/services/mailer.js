import logger from "../config/logger.js";

/**
 * Single outbound mail port for reservation notices.
 * Development logs the message; production can wire SMTP via MAIL_FROM later.
 */
export async function send({ to, subject, body }) {
  if (!to) {
    throw new Error("Mail recipient is required.");
  }

  if (process.env.NODE_ENV === "test") {
    return { to, subject, body };
  }

  const from = process.env.MAIL_FROM;
  logger.info(`Mail to=${to} from=${from || "(unset)"} subject=${subject}`);
  logger.info(body);
  return { to, subject, body, from };
}

let transport = null;

export function setMailTransport(fn) {
  transport = fn;
}

export function resetMailTransport() {
  transport = null;
}

export async function sendEmail({ to, subject, text }) {
  if (!to?.trim()) {
    const error = new Error("A valid recipient email is required.");
    error.code = "MISSING_RECIPIENT";
    throw error;
  }

  if (transport) {
    await transport({ to: to.trim(), subject, text });
    return;
  }

  await send({ to: to.trim(), subject, body: text });
}
