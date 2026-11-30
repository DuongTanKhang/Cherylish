import Link from "next/link";
import styles from "./legal-page.module.css";

type LegalSection = { title: string; paragraphs: string[] };

export default function LegalPage({
  eyebrow,
  title,
  intro,
  sections,
}: {
  eyebrow: string;
  title: string;
  intro: string;
  sections: LegalSection[];
}) {
  return (
    <main className={styles.page}>
      <article className={styles.article}>
        <Link href="/" className={styles.brand}>Cherylish Jewelry</Link>
        <p className={styles.eyebrow}>{eyebrow}</p>
        <h1>{title}</h1>
        <p className={styles.intro}>{intro}</p>
        <div className={styles.sections}>
          {sections.map((section) => (
            <section className={styles.section} key={section.title}>
              <h2>{section.title}</h2>
              {section.paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
            </section>
          ))}
        </div>
        <footer className={styles.footer}>
          Cherylish Jewelry · <a href="mailto:cherylishjewelry@gmail.com">cherylishjewelry@gmail.com</a>
        </footer>
      </article>
    </main>
  );
}
