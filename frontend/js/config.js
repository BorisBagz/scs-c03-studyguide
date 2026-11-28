// Valores publicos (no son secretos): salen de los Outputs del stack SAM
// (`sam deploy` los imprime). La seguridad la dan el login de Cognito y el
// authorizer de API Gateway, no el ocultar estos valores.
const CONFIG = {
  API_BASE_URL: "https://glg761wja8.execute-api.us-east-1.amazonaws.com/prod",
  COGNITO_DOMAIN: "https://scs-c03-studyguide-boris.auth.us-east-1.amazoncognito.com",
  CLIENT_ID: "REPLACE_WITH_USER_POOL_CLIENT_ID",
};
