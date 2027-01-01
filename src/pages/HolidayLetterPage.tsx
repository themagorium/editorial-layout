import { Link } from "react-router-dom";
import EditorialHeader from "@/components/editorial/EditorialHeader";
import EditorialFooter from "@/components/editorial/EditorialFooter";

const PARAGRAPHS = [
  "As we approach the close of 2026, I would like to extend my warmest wishes to our readers, friends and the international community that has welcomed The Magorium since its inception.",
  "This year has taken us from the shores of the Mediterranean to the auction rooms of New York, from extraordinary advances in science and technology to the cultural and sporting institutions whose traditions span generations. Along the way, we have had the privilege of meeting remarkable individuals who share a genuine passion for their respective disciplines.",
  "Our December edition offers a particularly fitting conclusion to the year. We celebrate a century of equestrian excellence in Geneva, 125 years of the Nobel Prizes and the long-awaited opening of the Guggenheim Abu Dhabi. We explore Christmas traditions around the world and examine the technological and economic developments that will shape the year ahead.",
  "On a more personal note, I pay tribute to Warren Buffett, an individual whose philosophy, principles and perspective on life I have long admired.",
  "With this edition, we also introduce The Magorium Conversations, an editorial series particularly close to my heart. Through conversations with individuals across generations and disciplines, we will explore philanthropy, scientific discovery, human wellbeing, the preservation of our natural world and the responsibilities that accompany success and influence.",
  "In 2027, our editorial calendar will continue to take us across the Americas, Europe, Asia and the Middle East, beginning the year with the international gathering in Davos, the Australian Open and the distinguished winter traditions of St. Moritz.",
  "I am particularly grateful to those who have supported The Magorium during its inaugural year and to our readers who have introduced the publication to their friends, families and colleagues around the world.",
  "Wherever you may find yourself this holiday season, I hope you have the opportunity to spend time with those you cherish and to remember those for whom this time of year may be particularly difficult.",
  "I wish you and your loved ones a wonderful holiday season and a 2027 filled with good health, happiness, peace and prosperity.",
];

export default function HolidayLetterPage() {
  return (
    <div className="min-h-screen bg-background">
      <EditorialHeader />
      <main className="container mx-auto px-4 py-12 md:py-20 max-w-2xl">
        <header className="text-center mb-12">
          <p className="text-xs font-sans uppercase tracking-widest text-primary mb-5">Editor's Letter</p>
          <h1 className="font-editorial text-[clamp(1.5rem,7.6vw,2.25rem)] md:text-5xl font-bold text-foreground leading-tight">
            {/* Two fixed lines: "The" never separates from "Year Ahead". */}
            <span className="block whitespace-nowrap">Season's Greetings &amp;</span>{" "}
            <span className="block whitespace-nowrap">The Year Ahead</span>
          </h1>
          <p className="mt-6 text-sm font-sans text-muted-foreground">By Millie Sealana | December 2026</p>
          <div className="mx-auto mt-8 h-px w-16 bg-primary" />
        </header>

        <div className="font-sans font-light text-lg leading-relaxed text-foreground space-y-6">
          {PARAGRAPHS.map((text) => <p key={text}>{text}</p>)}
        </div>

        <div className="mt-12 font-editorial text-lg text-foreground">
          <p className="font-sans font-light">Warmest wishes,</p>
          <p className="mt-4 text-2xl font-bold">Millie Sealana</p>
          <p className="mt-1 text-sm font-sans text-muted-foreground">Founder &amp; Editor-in-Chief</p>
          <p className="text-sm font-sans text-muted-foreground">The Magorium</p>
          <p className="mt-4 text-base italic text-primary">Where curated becomes legend.</p>
        </div>

        <p className="mt-14 pt-6 border-t border-border text-sm font-sans">
          <Link to="/editors-letter/founding" className="text-muted-foreground underline underline-offset-4 hover:text-foreground transition-colors">
            Read our founding Editor's Letter
          </Link>
        </p>
      </main>
      <EditorialFooter />
    </div>
  );
}
