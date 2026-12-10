import { bindStudentProfile, findProfileBySubject } from "@/database";
import { auth0 } from "@/lib/auth0";
import { getSignInPicture } from "@/lib/profile";

export async function loadCurrentProfile() {
  const session = await auth0.getSession();
  if (!session?.user.sub) return { status: "signed-out" } as const;

  const { sub, email, email_verified, name, picture } = session.user;
  const verifiedEmail = email_verified === true && email?.trim();
  const profile =
    (await findProfileBySubject(sub)) ??
    (verifiedEmail &&
      (await bindStudentProfile({
        subject: sub,
        email: verifiedEmail,
        fullName: name?.trim().slice(0, 100) || verifiedEmail.slice(0, 100),
      })));

  if (!profile?.active)
    return {
      status: "denied",
      message:
        !profile && !verifiedEmail
          ? "Verify your account email before setting up your profile."
          : "Your sign-in cannot access this profile. Contact Fomous support for help.",
    } as const;

  return {
    status: "ready",
    profile,
    email: email || profile.email,
    picture: getSignInPicture(picture),
  } as const;
}
