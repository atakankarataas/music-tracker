import type { Metadata } from "next";

import { BrandMark } from "@/components/brand-mark";
import { XpIcon } from "@/components/xp-icon";
import { LoginForm } from "./login-form";
import styles from "./login.module.css";

export const metadata: Metadata = {
  title: "Sign in",
};

export default function LoginPage() {
  return (
    <main className={styles.shell}>
      <div className={styles.intro}>
        <span className={styles.logo}><BrandMark size={44} /></span>
        <h1>atakan.fm</h1>
        <p>To begin, enter your name and password</p>
      </div>
      <div className={styles.account}>
        <span className={styles.picture}><XpIcon name="track" size={52} /></span>
        <LoginForm />
      </div>
    </main>
  );
}
