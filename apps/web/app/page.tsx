import { Header } from "@/components/landing/Header";
import { Hero } from "@/components/landing/Hero";
import { MeetKobo } from "@/components/landing/MeetKobo";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { Features } from "@/components/landing/Features";
import { Pricing } from "@/components/landing/Pricing";
import { Faq } from "@/components/landing/Faq";
import { Footer } from "@/components/landing/Footer";

export default function Home() {
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Header />
      <main id="main">
        <Hero />
        <MeetKobo />
        <HowItWorks />
        <Features />
        <Pricing />
        <Faq />
      </main>
      <Footer />
    </>
  );
}
