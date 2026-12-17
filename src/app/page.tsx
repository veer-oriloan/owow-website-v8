import { Film } from "@/components/Film";
import { Layers } from "@/components/Layers";
import { Method } from "@/components/Method";
import { Hall } from "@/components/Hall";
import { End } from "@/components/End";
import { Footer } from "@/components/Footer";

/** V8 (draft): the scroll film as ink drawings on a dark drafting sheet. V7 (the oil-painting film) is kept in versions/v7. */
export default function Home() {
  return (
    <>
      <Film />
      <Layers />
      <Method />
      <Hall />
      <End />
      <Footer />
    </>
  );
}
