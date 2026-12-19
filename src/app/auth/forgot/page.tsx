import type { Metadata } from "next";
import { ForgotForm } from "./form";

export const metadata: Metadata = { title: "استعادة كلمة المرور", robots: { index: false } };

export default function ForgotPage() {
  return (
    <div className="narrow-x auth-page">
      <h1 className="font-title text-4xl text-gold mb-8">استعادة كلمة المرور</h1>
      <ForgotForm />
    </div>
  );
}
