import { z } from 'zod';
import { isValidTimeZone } from '../utils/time.utils';

export const RegisterUserSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters long'),
  tenantId: z.string().uuid('Invalid tenant ID format'),
});

export const LoginUserSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const SignupSchema = z.object({
  companyName: z.string().min(2, 'Company name must be at least 2 characters').max(100),
  email: z.string().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters long'),
  // Sent by the browser (Intl API) so "business hours" match where the company is.
  timeZone: z.string().refine(isValidTimeZone, 'Invalid time zone').optional(),
});

export type RegisterUserDto = z.infer<typeof RegisterUserSchema>;
export type LoginUserDto = z.infer<typeof LoginUserSchema>;
export type SignupDto = z.infer<typeof SignupSchema>;
