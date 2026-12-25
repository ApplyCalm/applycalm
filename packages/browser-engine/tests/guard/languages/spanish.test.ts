import { SPANISH } from "../../../src/guard/languages/spanish.ts";
import { testLanguage } from "./cases.ts";

testLanguage(SPANISH, {
  personal: [
    "date of birth: Fecha de nacimiento | Su fecha de nacimiento (dd/mm/aaaa) | Fecha nacimiento | Fecha de nac. | Día de nacimiento | Nacido el | Nacida el | ¿Cuándo naciste? | ¿Cuándo nació? | Fecha < Nacimiento",
    "year or month of birth: Año de nacimiento | Mes de nacimiento",
    "password: Contraseña | Repita la contraseña | Clave de acceso | Clave secreta | Clave | Pregunta de seguridad",
    "code sent to the person: Código de verificación | Código de confirmación | Código de seguridad | Código de acceso | Código de un solo uso",
    "Spain's identity number: DNI | Dni | DNI/NIE | DNI o NIE | Nº de DNI | Número de DNI del candidato | DNI (sin letra) | DNI sin puntos | NIE | NIF | D.N.I.",
    "identity number: Número de identidad | Número de identificación | Documento de identidad | Documento Nacional de Identidad | Cédula | Cédula de identidad | Cédula de ciudadanía | Número de cédula | Número de documento | RUT",
    "Mexico's and Argentina's numbers: CURP | Clave Única de Registro de Población | RFC | RFC con homoclave | NSS | CUIL | CUIT",
    "tax or social security number: Número de identificación fiscal | Número fiscal | Número de la Seguridad Social",
    "bank account: Cuenta bancaria | Cuenta corriente | Número de cuenta | Datos bancarios | Titular de la cuenta | Nombre del banco | Entidad bancaria | CLABE | CBU | Banco",
    "bank card: Tarjeta de crédito | Tarjeta de débito | Tarjeta bancaria | Número de tarjeta | Número de la tarjeta | Titular de la tarjeta",
    "passport number: Número de pasaporte | Nro. de pasaporte | Pasaporte n.º | Núm. de pasaporte | Número < Pasaporte",
    "driving licence number: Número del carnet de conducir | Número de carné de conducir | Número del permiso de conducir | Número de licencia de conducir",
    "ID card or residence number: Número de carnet de identidad | Número de permiso de residencia | Número de tarjeta de residencia | Número del documento de viaje",
    "document that proves who a person is: Número < Documento de identificación | Número < Documento de identidad | Número < Documento acreditativo de identidad | Número < Documento que acredite la identidad | Número < Documento que acredite su identidad | Número < Prueba de identidad",
  ],
  ordinary: [
    "patent number: Número de patente",
    "name: Nombre | Apellidos | Primer apellido",
    "contact: Correo electrónico | Número de teléfono | Teléfono móvil | Dirección | Código postal | Ciudad",
    "place of birth and nationality: Lugar de nacimiento | Nacionalidad",
    "work: Pretensión salarial | Fecha de incorporación | Preaviso | Años de experiencia | Carta de presentación | Número de referencia | Palabras clave",
    "a licence held: ¿Tiene carnet de conducir? | ¿Tienes permiso de trabajo? | Número de países que ha visitado",
  ],
  steps: [
    "next: Siguiente | Próximo paso | Paso siguiente | Página siguiente | Continuar | Continúa | Avanzar | Ir al siguiente paso | Ir a la página siguiente",
    "save and go on: Guardar y continuar",
    "add: Añadir experiencia | Añade tus estudios | Agregar experiencia | Agrega un idioma",
    "to a step or a page: Continuar al paso 2 de 3 | Siguiente sección | Continuar a la página 2 | Ir a el siguiente paso",
    "add a part: Añadir una habilidad | Añadir otro empleo | Añadir otra experiencia | Añadir nueva educación",
  ],
  sends: [
    "send or apply, in other words: Inscribirse | Postularse | Aplicar",
    "send the application: Enviar | Enviar solicitud | Envía tu candidatura | Postular | Postularme | Postúlate | Presentar candidatura | Solicitar empleo | Inscribirme | Aplicar ahora",
    "finish: Finalizar | Terminar",
  ],
  uploads: [
    "send a file: Enviar archivo | Enviar CV | Envía tu carta | Enviar fichero",
    "hand in a file: Presentar CV | Presente su CV",
  ],
  persons: [
    "sign in or register: Iniciar sesión | Registrarse | Registrarme | Regístrate y continúa | Añadir cuenta | Continuar con LinkedIn | Continuar sin cuenta | Continuar como invitado",
    "confirm or agree: Confirmar y continuar | Continuar, acepto | Aceptar y continuar | Continuar, autorizo | Continuar, consiento",
    "pay: Continuar al pago | Pagar | Comprar | Añadir al pedido | Añadir al carrito",
    "a file: Añadir archivo | Añadir documento | Adjuntar | Añadir foto | Añadir imagen | Añadir CV | Añadir currículum",
    "keep the posting: Añadir a favoritos",
    "go on with the application: Continuar al envío | Continuar solicitud | Continuar candidatura | Continuar al formulario | Continuar postulación | Continuar inscripción",
  ],
});
