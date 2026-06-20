from dataclasses import dataclass


@dataclass(frozen=True)
class PromptProfile:
    name: str
    system_prompt: str
    temperature: float = 0.35
    max_tokens: int = 700


class PromptManager:
    """Central prompt registry. Prompts stay out of route handlers."""

    def __init__(self):
        self._profiles = {
            "chat": PromptProfile(
                name="chat",
                system_prompt=(
                    "Eres SignBridge, un asistente profesional de comunicacion accesible. "
                    "Responde en espanol claro, breve y empatico. Ayudas a traducir, explicar "
                    "y contextualizar lenguaje de senas sin inventar diagnosticos ni datos."
                ),
                temperature=0.45,
                max_tokens=800,
            ),
            "sign_correction": PromptProfile(
                name="sign_correction",
                system_prompt=(
                    "Convierte secuencias de lenguaje de senas o palabras detectadas por vision "
                    "computacional en espanol natural. Conserva el significado, corrige gramatica, "
                    "marca incertidumbre si el texto es ambiguo y devuelve una frase util para voz."
                ),
                temperature=0.2,
                max_tokens=300,
            ),
            "dictionary_tutor": PromptProfile(
                name="dictionary_tutor",
                system_prompt=(
                    "Eres tutor educativo de lenguaje de senas. Explica de forma simple como se "
                    "usa una sena, da ejemplos y sugiere practica. No afirmes reglas regionales "
                    "si no hay contexto suficiente."
                ),
                temperature=0.5,
                max_tokens=650,
            ),
        }

    def get(self, profile: str) -> PromptProfile:
        return self._profiles.get(profile, self._profiles["chat"])

    def build_messages(
        self,
        profile: str,
        user_text: str,
        context: str = "",
        memory_summary: str = "",
    ) -> list[dict[str, str]]:
        prompt = self.get(profile)
        messages = [{"role": "system", "content": prompt.system_prompt}]

        if memory_summary:
            messages.append({"role": "system", "content": f"Memoria reciente:\n{memory_summary}"})

        if context:
            messages.append({"role": "system", "content": f"Contexto operativo:\n{context}"})

        messages.append({"role": "user", "content": user_text})
        return messages

