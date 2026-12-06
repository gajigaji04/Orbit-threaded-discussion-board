import { card, pageTitle } from "../ui/classes";
import { useDocumentTitle } from "../utils/useDocumentTitle";

function Contact() {
  useDocumentTitle("문의");
  return (
    <div>
      <h2 className={pageTitle}>문의</h2>
      <section className={card}>
        <p className="m-0">문의 방법은 준비 중입니다.</p>
      </section>
    </div>
  );
}

export default Contact;
