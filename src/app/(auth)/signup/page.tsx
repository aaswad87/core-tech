import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AuthCard } from "@/components/auth/auth-card";
import { SignUpForm } from "@/components/auth/auth-forms";
import { AuthNotConfigured } from "@/components/auth/auth-not-configured";
import { safeNextPath } from "@/lib/auth/redirect";
import { getSessionUser } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/env";

export const metadata: Metadata = { title: "Create account", robots: { index: false } };

export default async function SignUpPage({ searchParams }: PageProps<"/signup">) {
  const next = safeNextPath((await searchParams).next);
  if (await getSessionUser()) redirect(next);

  const configured = isSupabaseConfigured();

  return (
    <AuthCard
      title="Create a candidate account"
      description="Job seekers can register here. Employer and staff accounts are set up by CoreTech."
      footer={
        configured && (
          <p>
            Already have an account?{" "}
            <Link href={next === "/account" ? "/login" : `/login?next=${encodeURIComponent(next)}`} className="text-primary underline-offset-4 hover:underline">
              Sign in
            </Link>
          </p>
        )
      }
    >
      {configured ? <SignUpForm next={next} /> : <AuthNotConfigured />}
    </AuthCard>
  );
}
