import type { Metadata } from "next";
import { ResetForm } from "./form";

export const metadata: Metadata = { title: "كلمة مرور جديدة", robots: { index: false } };

export default function ResetPage() {
  return (
    <div className="narrow-x auth-page">
      <h1 className="font-title text-4xl text-gold mb-8">كلمة مرور جديدة</h1>
      <ResetForm />
    </div>
  );
}
