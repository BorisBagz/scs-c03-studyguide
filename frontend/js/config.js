// Valores publicos (no son secretos): salen de los Outputs del stack SAM
// (`sam deploy` los imprime). La seguridad la dan el login de Cognito y el
// authorizer de API Gateway, no el ocultar estos valores.
const CONFIG = {
  API_BASE_URL: "https://glg761wja8.execute-api.us-east-1.amazonaws.com/prod",
  COGNITO_DOMAIN: "https://scs-c03-studyguide-boris.auth.us-east-1.amazoncognito.com",
  USER_POOL_ID: "us-east-1_YEDtNLRta",
  CLIENT_ID: "5t77d7imrkkjrmdlhh7eb121nq",
};
