import { PenLine, Signature, CalendarDays, User, AtSign, Type, SquareCheck } from "lucide-react";
import type { TipoCampo } from "@/lib/types";

export const ICONE_CAMPO: Record<TipoCampo, React.ComponentType<{ className?: string; style?: React.CSSProperties }>> = {
  assinatura: PenLine,
  rubrica: Signature,
  data: CalendarDays,
  nome: User,
  email: AtSign,
  texto: Type,
  caixa: SquareCheck,
};
