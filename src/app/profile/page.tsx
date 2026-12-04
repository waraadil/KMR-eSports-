import PageShell from "@/components/site/PageShell";
import Section from "@/components/site/Section";
import ProfileForm from "@/components/profile/ProfileForm";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const metadata = { title: "Profile" };

export default async function ProfilePage() {
  const user = await requireUser("/profile");
  return (
    <PageShell theme="theme-violet">
      <Section className="pt-36 md:pt-44">
        <h1 className="font-display text-4xl font-bold text-white">Profile</h1>
        <p className="mt-2 text-zinc-400">Your name, picture, bio and password.</p>
        <ProfileForm user={user} />
      </Section>
    </PageShell>
  );
}
