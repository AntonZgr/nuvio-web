import nodemailer from "nodemailer";
import type { SmtpTransportFactory } from "./mailer.service.ts";

export const createSmtpTransport: SmtpTransportFactory = (options) =>
	nodemailer.createTransport(options);
