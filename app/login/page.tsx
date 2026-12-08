import type { Metadata } from "next";
import LoginForm from "@/components/LoginForm";
import { demoLogin, usingDemoLogin } from "@/lib/session";

export const metadata: Metadata = { title: "Sign in · Alpanoes seller dashboard" };

export default function LoginPage() {
  return <LoginForm demo={usingDemoLogin() ? demoLogin : null} />;
}
