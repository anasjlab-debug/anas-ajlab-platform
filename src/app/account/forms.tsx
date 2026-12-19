"use client";
import { ActionForm, Field } from "@/components/Form";
import { removeBookmark, updateNotificationPrefs, updateProfile } from "@/app/actions/reader";
import { deleteAccountAction } from "@/app/actions/auth";

const PREF_LABELS: [string, string][] = [["new_chapter", "فصول جديدة في الأعمال التي أتابعها"], ["reply", "ردود على تعليقاتي"], ["author_reply", "ردود الكاتب"], ["reaction", "تفاعلات على تعليقاتي"], ["announcement", "إعلانات النشر"], ["badge", "الأوسمة الجديدة"]];

export function ProfileForm({ displayName, username, realName, bio }: { displayName: string; username: string; realName: string; bio: string }) {
  return (
    <ActionForm action={updateProfile} submit="حفظ">{(s) => (<>
      <Field name="displayName" label="اسم العرض (علني)" state={s} defaultValue={displayName} />
      <Field name="username" label="اسم المستخدم (علني)" state={s} defaultValue={username} />
      <Field name="realName" label="الاسم الحقيقي (اختياري، خاص)" state={s} required={false} defaultValue={realName} />
      <div><label htmlFor="bio" className="label">نبذة (اختياري)</label><textarea id="bio" name="bio" className="textarea !min-h-[90px]" maxLength={500} defaultValue={bio} /></div>
    </>)}</ActionForm>
  );
}

export function PrefsForm({ prefs }: { prefs: Record<string, boolean> }) {
  return (
    <ActionForm action={updateNotificationPrefs} submit="حفظ التفضيلات">{() => (
      <ul className="space-y-2">{PREF_LABELS.map(([k, l]) => (<li key={k}><label className="flex items-center gap-2"><input type="checkbox" name={k} defaultChecked={prefs[k] ?? true} /> {l}</label></li>))}</ul>
    )}</ActionForm>
  );
}

export function DeleteAccountForm() {
  return <ActionForm action={deleteAccountAction} submit="احذف حسابي نهائيًا" danger>{(s) => <Field name="confirm" label="اكتب كلمة «حذف» للتأكيد" state={s} />}</ActionForm>;
}

export function RemoveBookmarkForm({ id }: { id: string }) {
  return <ActionForm action={removeBookmark} submit="حذف" className="">{() => <input type="hidden" name="id" value={id} />}</ActionForm>;
}
