import re

class AINaturalLanguage:
    """
    Motor de Procesamiento de Lenguaje Natural (NLP).
    Corrige la gramática propia de la Lengua de Señas (LSBO) y la adapta al español natural,
    además de sugerir respuestas automáticas como un Chatbot institucional.
    """
    
    def __init__(self):
        # Diccionario de reglas de corrección gramatical (LSBO -> Español Natural)
        self.grammar_rules = {
            r"\bhola\b": "Hola, buenos dias.",
            r"\bgracias\b": "Muchas gracias.",
            r"\bcomo estas\b": "Como estas el dia de hoy?",
            r"\bque tal\b": "Que tal? En que te puedo ayudar?",
            r"\byo cabeza dolor\b": "Me duele la cabeza.",
            r"\byo dolor cabeza\b": "Tengo mucho dolor de cabeza.",
            r"\byo hospital necesitar\b": "Necesito ir al hospital.",
            r"\byo doctor querer\b": "Quisiera ver a un doctor, por favor.",
            r"\bustedes ayuda yo\b": "Por favor, ayúdenme.",
            r"\byo ticket querer\b": "Quisiera sacar un ticket.",
            r"\bdonde baño\b": "¿Dónde está el baño?",
            r"\byo dinero retirar\b": "Quiero retirar dinero."
        }
        
    def correct_grammar(self, text: str) -> str:
        """Aplica las reglas gramaticales para suavizar la traducción."""
        text_lower = text.lower()
        for pattern, correction in self.grammar_rules.items():
            if re.search(pattern, text_lower):
                return correction
        
        # Correcciones básicas de capitalización
        return text.capitalize()

    def get_smart_reply(self, user_intent: str) -> str:
        """Lógica de Chatbot: Sugiere una respuesta automática basada en el contexto."""
        intent = user_intent.lower()
        if "hola" in intent:
            return "Hola, ¿en qué podemos ayudarle hoy?"
        elif "gracias" in intent:
            return "Es un placer servirle."
        elif "ayuda" in intent:
            return "Por favor, tome asiento, enseguida le asistimos."
        return ""
