import re


class AINaturalLanguage:
    """
    Motor de Procesamiento de Lenguaje Natural (NLP).
    Corrige la gramática propia de la Lengua de Señas (LSBO) y la adapta al español natural,
    además de sugerir respuestas automáticas como un Chatbot institucional.

    La LSBO utiliza una estructura gramatical diferente al español oral:
    - Orden SOV (Sujeto-Objeto-Verbo) o topicalización del objeto
    - Omisión de artículos, preposiciones y verbos copulativos
    - Uso de clasificadores y expresiones faciales como marcadores gramaticales
    - Énfasis mediante repetición o movimiento

    Las reglas están organizadas por categoría temática para facilitar su
    mantenimiento y ampliación.
    """

    def __init__(self):
        # ── Reglas de corrección gramatical (LSBO -> Español Natural) ──
        # Organizadas por contexto institucional para facilitar mantenimiento.
        # Cada tupla es (patrón_regex, corrección_español).
        # Los patrones se evalúan en orden; el primero que coincida gana.

        self.grammar_rules = {}

        # ── Saludos y despedidas ───────────────────────────────────────
        self._add_rules({
            r"\bhola\b": "Hola, buenos días.",
            r"\bhola buenos dias\b": "Hola, buenos días. ¿En qué le puedo ayudar?",
            r"\bhola buenas tardes\b": "Hola, buenas tardes. ¿En qué le puedo ayudar?",
            r"\bhola buenas noches\b": "Hola, buenas noches.",
            r"\bbuenos dias\b": "Buenos días.",
            r"\bbuenas tardes\b": "Buenas tardes.",
            r"\bbuenas noches\b": "Buenas noches.",
            r"\badios\b": "Adiós, que le vaya bien.",
            r"\bhasta luego\b": "Hasta luego.",
            r"\bchau\b": "Adiós.",
            r"\bnos vemos\b": "Nos vemos, hasta pronto.",
        })

        # ── Agradecimiento y cortesía ──────────────────────────────────
        self._add_rules({
            r"\bgracias\b": "Muchas gracias.",
            r"\bgracias mucho\b": "Muchísimas gracias.",
            r"\bpor favor\b": "Por favor.",
            r"\bperdon\b": "Disculpe, perdón.",
            r"\bdisculpa\b": "Disculpe.",
            r"\bpermiso\b": "Con permiso.",
            r"\bde nada\b": "De nada, con gusto.",
        })

        # ── Presentación personal ──────────────────────────────────────
        self._add_rules({
            r"\byo nombre (.+)$": r"Mi nombre es \1.",
            r"\bmi nombre (.+)$": r"Mi nombre es \1.",
            r"\byo sordo\b": "Soy una persona sorda.",
            r"\byo sorda\b": "Soy una persona sorda.",
            r"\byo no escuchar\b": "No puedo escuchar.",
            r"\byo no oir\b": "No puedo oír.",
            r"\byo no hablar\b": "No puedo hablar.",
        })

        # ── Preguntas comunes ──────────────────────────────────────────
        self._add_rules({
            r"\bcomo estas\b": "¿Cómo estás el día de hoy?",
            r"\bque tal\b": "¿Qué tal? ¿En qué te puedo ayudar?",
            r"\bque hora\b": "¿Qué hora es?",
            r"\bdonde baño\b": "¿Dónde está el baño?",
            r"\bdonde salida\b": "¿Dónde está la salida?",
            r"\bdonde entrada\b": "¿Dónde está la entrada?",
            r"\bcuanto cuesta\b": "¿Cuánto cuesta?",
            r"\bcuanto vale\b": "¿Cuánto vale?",
            r"\bcuanto tiempo esperar\b": "¿Cuánto tiempo tengo que esperar?",
            r"\bcuando listo\b": "¿Cuándo estará listo?",
            r"\bquien atender\b": "¿Quién me puede atender?",
            r"\bque necesitar\b": "¿Qué necesito?",
            r"\bque documento necesitar\b": "¿Qué documentos necesito?",
        })

        # ── Necesidades básicas ────────────────────────────────────────
        self._add_rules({
            r"\byo agua querer\b": "Quiero agua, por favor.",
            r"\byo agua necesitar\b": "Necesito agua, por favor.",
            r"\byo comida querer\b": "Quiero comer algo.",
            r"\byo comida necesitar\b": "Necesito comer algo.",
            r"\byo baño necesitar\b": "Necesito ir al baño.",
            r"\byo baño querer\b": "Necesito usar el baño.",
            r"\byo descansar\b": "Necesito descansar.",
            r"\byo sentar\b": "¿Puedo sentarme?",
            r"\byo silla necesitar\b": "Necesito una silla, por favor.",
            r"\byo esperar\b": "Voy a esperar.",
            r"\byo esperar donde\b": "¿Dónde debo esperar?",
        })

        # ── Salud y emergencias ────────────────────────────────────────
        self._add_rules({
            r"\byo cabeza dolor\b": "Me duele la cabeza.",
            r"\byo dolor cabeza\b": "Tengo mucho dolor de cabeza.",
            r"\byo estomago dolor\b": "Me duele el estómago.",
            r"\byo dolor estomago\b": "Me duele mucho el estómago.",
            r"\byo pecho dolor\b": "Tengo dolor en el pecho.",
            r"\byo dolor pecho\b": "Me duele el pecho.",
            r"\byo espalda dolor\b": "Me duele la espalda.",
            r"\byo brazo dolor\b": "Me duele el brazo.",
            r"\byo pierna dolor\b": "Me duele la pierna.",
            r"\byo diente dolor\b": "Me duele un diente.",
            r"\byo muela dolor\b": "Me duele una muela.",
            r"\byo ojo dolor\b": "Me duele el ojo.",
            r"\byo oido dolor\b": "Me duele el oído.",
            r"\byo garganta dolor\b": "Me duele la garganta.",
            r"\byo dolor\b": "Tengo dolor.",
            r"\byo enfermo\b": "Estoy enfermo.",
            r"\byo enferma\b": "Estoy enferma.",
            r"\byo fiebre\b": "Tengo fiebre.",
            r"\byo mareo\b": "Estoy mareado.",
            r"\byo vomitar\b": "Tengo ganas de vomitar.",
            r"\byo accidente\b": "Tuve un accidente.",
            r"\byo caer\b": "Me caí.",
            r"\byo sangre\b": "Estoy sangrando.",
            r"\byo hospital necesitar\b": "Necesito ir al hospital.",
            r"\byo doctor querer\b": "Quisiera ver a un doctor, por favor.",
            r"\byo doctor necesitar\b": "Necesito ver a un doctor.",
            r"\byo medicina necesitar\b": "Necesito mi medicina.",
            r"\byo medicina tomar\b": "Necesito tomar mi medicina.",
            r"\byo ambulancia\b": "Llamen una ambulancia, por favor.",
            r"\byo alergia\b": "Tengo una alergia.",
            r"\byo embarazada\b": "Estoy embarazada.",
            r"\bayuda\b": "¡Ayuda, por favor!",
            r"\bemergencia\b": "¡Es una emergencia!",
            r"\bpolicia\b": "¡Llamen a la policía!",
            r"\bbombero\b": "¡Llamen a los bomberos!",
            r"\bpeligro\b": "¡Hay peligro!",
        })

        # ── Contexto bancario ──────────────────────────────────────────
        self._add_rules({
            r"\byo dinero retirar\b": "Quiero retirar dinero.",
            r"\byo dinero depositar\b": "Quiero depositar dinero.",
            r"\byo dinero enviar\b": "Quiero enviar dinero.",
            r"\byo cuenta abrir\b": "Quiero abrir una cuenta.",
            r"\byo cuenta cerrar\b": "Quiero cerrar mi cuenta.",
            r"\byo saldo consultar\b": "Quiero consultar mi saldo.",
            r"\byo saldo ver\b": "Quiero ver mi saldo.",
            r"\byo tarjeta perder\b": "Perdí mi tarjeta.",
            r"\byo tarjeta bloquear\b": "Necesito bloquear mi tarjeta.",
            r"\byo tarjeta nueva\b": "Necesito una tarjeta nueva.",
            r"\byo prestamo querer\b": "Quiero solicitar un préstamo.",
            r"\byo prestamo pagar\b": "Quiero pagar mi préstamo.",
            r"\byo cheque cobrar\b": "Quiero cobrar un cheque.",
            r"\byo ticket querer\b": "Quisiera sacar un ticket.",
            r"\byo ticket necesitar\b": "Necesito un ticket de atención.",
            r"\byo transferencia\b": "Quiero hacer una transferencia.",
            r"\byo cambio moneda\b": "Quiero cambiar moneda.",
            r"\byo pagar\b": "Quiero realizar un pago.",
            r"\byo factura pagar\b": "Quiero pagar una factura.",
            r"\byo servicio pagar\b": "Quiero pagar un servicio.",
            r"\byo clave olvidar\b": "Olvidé mi clave.",
            r"\byo clave cambiar\b": "Quiero cambiar mi clave.",
        })

        # ── Contexto hospitalario ──────────────────────────────────────
        self._add_rules({
            r"\byo cita tener\b": "Tengo una cita médica.",
            r"\byo cita querer\b": "Quiero pedir una cita.",
            r"\byo cita necesitar\b": "Necesito agendar una cita.",
            r"\byo receta necesitar\b": "Necesito una receta médica.",
            r"\byo laboratorio\b": "Necesito hacerme análisis de laboratorio.",
            r"\byo radiografia\b": "Necesito hacerme una radiografía.",
            r"\byo vacuna\b": "Necesito ponerme una vacuna.",
            r"\byo operacion\b": "Necesito información sobre mi operación.",
            r"\byo alta medica\b": "¿Cuándo me dan el alta médica?",
            r"\byo seguro medico\b": "Tengo seguro médico.",
            r"\byo no seguro\b": "No tengo seguro médico.",
            r"\byo resultado examen\b": "Quiero ver los resultados de mi examen.",
            r"\byo internado\b": "Quiero visitar a un internado.",
            r"\byo familiar enfermo\b": "Mi familiar está enfermo.",
        })

        # ── Contexto seguridad / policía ───────────────────────────────
        self._add_rules({
            r"\byo denuncia\b": "Quiero hacer una denuncia.",
            r"\byo robo\b": "Quiero denunciar un robo.",
            r"\byo asalto\b": "Fui asaltado.",
            r"\byo documento perder\b": "Perdí mis documentos.",
            r"\byo carnet perder\b": "Perdí mi carnet de identidad.",
            r"\byo abogado necesitar\b": "Necesito un abogado.",
            r"\byo declarar\b": "Quiero prestar mi declaración.",
            r"\byo accidente transito\b": "Tuve un accidente de tránsito.",
            r"\byo violencia\b": "Estoy sufriendo violencia.",
            r"\byo miedo\b": "Tengo miedo.",
            r"\byo proteccion necesitar\b": "Necesito protección.",
        })

        # ── Trámites y documentos ──────────────────────────────────────
        self._add_rules({
            r"\byo documento necesitar\b": "Necesito un documento.",
            r"\byo firmar\b": "Necesito firmar.",
            r"\byo firmar donde\b": "¿Dónde debo firmar?",
            r"\byo fotocopia necesitar\b": "Necesito una fotocopia.",
            r"\byo formulario necesitar\b": "Necesito un formulario.",
            r"\byo formulario llenar\b": "Necesito ayuda para llenar el formulario.",
            r"\byo certificado necesitar\b": "Necesito un certificado.",
            r"\byo tramite hacer\b": "Quiero realizar un trámite.",
            r"\byo tramite estado\b": "Quiero saber el estado de mi trámite.",
            r"\byo carnet renovar\b": "Quiero renovar mi carnet.",
            r"\byo requisito saber\b": "¿Cuáles son los requisitos?",
        })

        # ── Emociones y estados ────────────────────────────────────────
        self._add_rules({
            r"\byo feliz\b": "Estoy feliz.",
            r"\byo contento\b": "Estoy contento.",
            r"\byo triste\b": "Estoy triste.",
            r"\byo preocupado\b": "Estoy preocupado.",
            r"\byo preocupada\b": "Estoy preocupada.",
            r"\byo enojado\b": "Estoy enojado.",
            r"\byo enojada\b": "Estoy enojada.",
            r"\byo nervioso\b": "Estoy nervioso.",
            r"\byo nerviosa\b": "Estoy nerviosa.",
            r"\byo cansado\b": "Estoy cansado.",
            r"\byo cansada\b": "Estoy cansada.",
            r"\byo bien\b": "Estoy bien.",
            r"\byo mal\b": "Estoy mal.",
            r"\byo confundido\b": "Estoy confundido.",
            r"\byo confundida\b": "Estoy confundida.",
            r"\byo tranquilo\b": "Estoy tranquilo.",
        })

        # ── Comunicación y accesibilidad ───────────────────────────────
        self._add_rules({
            r"\byo no entender\b": "No entiendo.",
            r"\byo entender\b": "Entiendo.",
            r"\byo saber\b": "Yo sé.",
            r"\byo no saber\b": "No sé.",
            r"\brepetir por favor\b": "¿Puede repetir, por favor?",
            r"\bmas lento por favor\b": "Más lento, por favor.",
            r"\bescribir por favor\b": "¿Puede escribirlo, por favor?",
            r"\byo leer\b": "Puedo leer.",
            r"\byo no leer\b": "No puedo leer.",
            r"\byo escribir\b": "Puedo escribir.",
            r"\byo no escribir\b": "No puedo escribir.",
            r"\binterprete necesitar\b": "Necesito un intérprete de señas.",
            r"\byo interprete querer\b": "Quisiera un intérprete, por favor.",
            r"\byo papel lapiz necesitar\b": "Necesito papel y lápiz para comunicarme.",
        })

        # ── Peticiones generales ───────────────────────────────────────
        self._add_rules({
            r"\bustedes ayuda yo\b": "Por favor, ayúdenme.",
            r"\byo ayuda necesitar\b": "Necesito ayuda.",
            r"\byo querer hablar\b": "Quiero comunicarme con alguien.",
            r"\byo informacion necesitar\b": "Necesito información.",
            r"\byo telefono necesitar\b": "Necesito usar el teléfono.",
            r"\byo taxi necesitar\b": "Necesito un taxi.",
            r"\byo ir casa\b": "Quiero irme a casa.",
            r"\byo familia llamar\b": "Necesito llamar a mi familia.",
            r"\byo mama llamar\b": "Necesito llamar a mi mamá.",
            r"\byo papa llamar\b": "Necesito llamar a mi papá.",
        })

        # ── Números y cantidades ───────────────────────────────────────
        self._add_rules({
            r"\buno\b": "Uno.",
            r"\bdos\b": "Dos.",
            r"\btres\b": "Tres.",
            r"\bcuatro\b": "Cuatro.",
            r"\bcinco\b": "Cinco.",
            r"\bseis\b": "Seis.",
            r"\bsiete\b": "Siete.",
            r"\bocho\b": "Ocho.",
            r"\bnueve\b": "Nueve.",
            r"\bdiez\b": "Diez.",
        })

        # ── Afirmación y negación ──────────────────────────────────────
        self._add_rules({
            r"\bsi\b": "Sí.",
            r"\bno\b": "No.",
            r"\bsi yo querer\b": "Sí, quiero.",
            r"\bno yo querer\b": "No quiero.",
            r"\bsi yo entender\b": "Sí, entiendo.",
            r"\bno yo entender\b": "No entiendo.",
            r"\btal vez\b": "Tal vez.",
            r"\bno se\b": "No sé.",
        })

        # Compile all patterns for faster matching
        self._compiled_rules: list[tuple[re.Pattern, str]] = [
            (re.compile(pattern, re.IGNORECASE), replacement)
            for pattern, replacement in self.grammar_rules.items()
        ]

    def _add_rules(self, rules: dict[str, str]) -> None:
        """Merge a batch of rules into the main dictionary."""
        self.grammar_rules.update(rules)

    def correct_grammar(self, text: str) -> str:
        """Aplica las reglas gramaticales para suavizar la traducción."""
        text_clean = text.strip()
        if not text_clean:
            return ""

        text_lower = text_clean.lower()

        # Try exact and regex matches against compiled rules
        for pattern, correction in self._compiled_rules:
            match = pattern.search(text_lower)
            if match:
                # Support backreferences in replacement (e.g. \1 for captured groups)
                try:
                    return pattern.sub(correction, text_lower, count=1)
                except re.error:
                    return correction

        # ── Fallback: structural transformations ──────────────────────
        # If no rule matched, attempt basic LSBO → Spanish reordering.

        words = text_clean.split()

        # Pattern: "YO <object> <verb>" → "<verb conjugated> <object>"
        if len(words) >= 3 and words[0].upper() == "YO":
            obj_part = " ".join(words[1:-1])
            verb = words[-1].lower()
            conjugations = {
                "querer": "Quiero", "necesitar": "Necesito", "tener": "Tengo",
                "buscar": "Busco", "pedir": "Pido", "preguntar": "Pregunto",
                "esperar": "Espero", "ir": "Quiero ir a",
                "poder": "Puedo", "saber": "Sé",
                "gustar": "Me gusta", "doler": "Me duele",
            }
            if verb in conjugations:
                return f"{conjugations[verb]} {obj_part.lower()}."

        # Pattern: "DONDE <noun>" → "¿Dónde está <noun>?"
        if len(words) >= 2 and words[0].upper() == "DONDE":
            rest = " ".join(words[1:]).lower()
            return f"¿Dónde está {rest}?"

        # Pattern: "CUANDO <noun/verb>" → "¿Cuándo <rest>?"
        if len(words) >= 2 and words[0].upper() == "CUANDO":
            rest = " ".join(words[1:]).lower()
            return f"¿Cuándo {rest}?"

        # Pattern: "CUANTO <noun>" → "¿Cuánto cuesta <noun>?"
        if len(words) >= 2 and words[0].upper() == "CUANTO":
            rest = " ".join(words[1:]).lower()
            return f"¿Cuánto {rest}?"

        # Correcciones básicas de capitalización
        return text_clean.capitalize()

    def get_smart_reply(self, user_intent: str) -> str:
        """Lógica de Chatbot: Sugiere una respuesta automática basada en el contexto."""
        intent = user_intent.lower()

        # Salud / emergencia replies
        if any(word in intent for word in ("dolor", "enfermo", "enferma", "sangre", "accidente", "emergencia")):
            return "Entendido. Por favor, tome asiento. Vamos a solicitar asistencia médica de inmediato."
        if any(word in intent for word in ("ambulancia", "bombero")):
            return "Entendido. Estamos contactando al servicio de emergencias ahora mismo."
        if any(word in intent for word in ("policia", "robo", "asalto", "violencia", "peligro")):
            return "Entendido. Estamos contactando a seguridad de inmediato. Por favor, espere aquí."

        # Cortesía replies
        if "hola" in intent:
            return "Hola, ¿en qué podemos ayudarle hoy?"
        if "gracias" in intent:
            return "Es un placer servirle."
        if "adios" in intent or "chau" in intent:
            return "Hasta luego, que le vaya bien."

        # Necesidades replies
        if "ayuda" in intent:
            return "Por favor, tome asiento, enseguida le asistimos."
        if "baño" in intent:
            return "El baño se encuentra al fondo del pasillo, a la derecha."
        if "agua" in intent or "comida" in intent:
            return "Enseguida le proporcionamos lo que necesita."
        if "esperar" in intent:
            return "El tiempo estimado de espera es de 10 a 15 minutos."

        # Bancario replies
        if any(word in intent for word in ("dinero", "cuenta", "tarjeta", "saldo", "prestamo", "cheque")):
            return "Con gusto lo atendemos. ¿Tiene su documento de identidad?"
        if "ticket" in intent:
            return "Por favor, tome un ticket del dispensador que está a la entrada."

        # Trámites replies
        if any(word in intent for word in ("documento", "tramite", "formulario", "certificado")):
            return "¿Podría proporcionarme su documento de identidad para verificar su información?"

        # Comunicación replies
        if "interprete" in intent:
            return "Vamos a solicitar un intérprete de señas. Por favor, espere un momento."
        if any(word in intent for word in ("escribir", "papel", "lapiz")):
            return "Por supuesto, le proporcionaré papel y lápiz."

        return ""
