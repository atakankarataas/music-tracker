import type { Metadata } from "next";

import { BrandMark } from "@/components/brand-mark";
import { LoginForm } from "./login-form";
import styles from "./login.module.css";

export const metadata: Metadata = {
  title: "Sign in",
};

export default function LoginPage() {
  return (
    <main className={styles["login-shell"]}>
      <div className={styles["login-card"]}>
        <div className={styles["login-header"]}>
          <div className={styles["login-logo"]}>
            <BrandMark size={24} />
          </div>
          <h1 className={styles["login-title"]}>
            atakan<span style={{ color: "var(--text-tertiary)" }}>.fm</span>
          </h1>
          <p className={styles["login-subtitle"]}>
            Sign in to continue
          </p>
        </div>
        <LoginForm />
      </div>
    </main>
  );
}
