# Drug API Documentation

**MedEx Drug Database API**

A REST API for accessing medicine and generic information from the MedEx database.

## Base URL

```text
https://drug-database-api.onrender.com
```

Replace this URL with your deployed API domain.

---

# 1. Authentication

This API uses API key authentication to control access to its endpoints.

Every request to an authenticated endpoint must include a valid API key in the HTTP request header.

### Request Header

| Header | Required | Description |
|---|---|---|
| `x-api-key` | Yes | Your API authentication key |

**Example**

```http
GET /api/drugs HTTP/1.1
Host: https://drug-database-api.onrender.com
x-api-key: YOUR_API_KEY
```

### Public Endpoints

The following endpoints do not require authentication:

| Method | Endpoint | Description |
|---|---|---|
| GET | `/` | API documentation |
| GET | `/health` | Health check |

All endpoints under `/api/` require a valid API key.

### Authentication Errors

| HTTP Status | Error | Description |
|---|---|---|
| 401 | `API key is required` | API key was not provided |
| 403 | `Invalid API key` | Provided API key is invalid |

**Example: Missing API Key**

```json
{
  "error": "API key is required"
}
```

**Example: Invalid API Key**

```json
{
  "error": "Invalid API key"
}
```

### Security Notes

- Keep your API key confidential.
- Never expose API keys in frontend applications or public repositories.
- Always use HTTPS when communicating with the API.
- Contact the API administrator if your API key needs to be rotated or revoked.

---

# 2. Health Check

Check whether the API is running and the data has been loaded.

**Endpoint**

```http
GET /health
```

**Example Response**

```json
{
  "status": "healthy",
  "uptime": 125.45,
  "timestamp": "2026-12-06T10:00:00.000Z",
  "services": {
    "api": "healthy",
    "data": "loaded"
  }
}
```

---

# 3. Drugs

## 3.1 Get All Drugs

Retrieve a paginated list of all available drugs.

**Endpoint**

```http
GET /api/drugs
```

**Query Parameters**

| Parameter | Type | Required | Default | Description |
|---|---|---|---|---|
| page | Integer | No | 1 | Page number |
| limit | Integer | No | 20 | Number of records per page (maximum 100) |

**Example Request**

```http
GET /api/drugs?page=1&limit=20
```

**Example Response**

```json
{
  "data": [
    {
      "brand_id": 123,
      "brand_name": "Napa",
      "generic_name": "Paracetamol",
      "strength": "500 mg",
      "dosage_form": "Tablet",
      "unit_price": 1.20
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 5000,
    "total_pages": 250,
    "has_next_page": true,
    "has_previous_page": false
  }
}
```

Each drug object contains the original database fields along with the calculated `unit_price`.

## 3.2 Get Drug by ID

Retrieve a specific drug using its brand ID.

**Endpoint**

```http
GET /api/drugs/:id
```

**Path Parameters**

| Parameter | Type | Required | Description |
|---|---|---|---|
| id | Integer | Yes | Drug brand ID |

**Example Request**

```http
GET /api/drugs/123
```

**Example Response**

```json
{
  "brand_id": 123,
  "brand_name": "Napa",
  "generic_name": "Paracetamol",
  "strength": "500 mg",
  "dosage_form": "Tablet",
  "unit_price": 1.20
}
```

## 3.3 Search Drugs by Brand Name

Search for drugs using their brand names.

The search supports partial matches and prioritizes results as follows:

1. Brand names starting with the search term.
2. Brand names containing the search term.

Results within each group are sorted alphabetically.

**Endpoint**

```http
GET /api/drugs/search
```

**Query Parameters**

| Parameter | Type | Required | Default | Description |
|---|---|---|---|---|
| brand_name | String | Yes | - | Brand name or partial brand name |
| page | Integer | No | 1 | Page number |
| limit | Integer | No | 20 | Number of records per page (maximum 100) |

**Example Request**

```http
GET /api/drugs/search?brand_name=para&page=1&limit=20
```

**Example Response**

```json
{
  "data": [
    {
      "brand_id": 123,
      "brand_name": "Paracetamol",
      "generic_name": "Paracetamol",
      "unit_price": 1.20
    },
    {
      "brand_id": 124,
      "brand_name": "Paracil",
      "generic_name": "Paracetamol",
      "unit_price": 1.50
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 2,
    "total_pages": 1,
    "has_next_page": false,
    "has_previous_page": false
  }
}
```

**Error Response**

Missing or empty `brand_name`:

```json
{
  "error": "brand_name query parameter is required"
}
```

## 3.4 Get Drug Alternatives by Brand Name

Retrieve alternative brands containing the same generic medicine as the specified brand.

The original drug is excluded from the alternatives list.

**Endpoint**

```http
GET /api/drugs/alternatives
```

**Query Parameters**

| Parameter | Type | Required | Default | Description |
|---|---|---|---|---|
| brand_name | String | Yes | - | Exact brand name |
| page | Integer | No | 1 | Page number |
| limit | Integer | No | 20 | Number of records per page (maximum 100) |

**Example Request**

```http
GET /api/drugs/alternatives?brand_name=Napa&page=1&limit=20
```

**Example Response**

```json
{
  "drug": {
    "brand_id": 123,
    "brand_name": "Napa",
    "generic_name": "Paracetamol",
    "dosage_form": "Tablet",
    "strength": "500 mg",
    "unit_price": 1.20,
    "id": 0
  },
  "alternatives": [
    {
      "brand_id": 124,
      "brand_name": "Ace",
      "generic_name": "Paracetamol",
      "dosage_form": "Tablet",
      "strength": "500 mg",
      "unit_price": 1.50
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 10,
    "total_pages": 1,
    "has_next_page": false,
    "has_previous_page": false
  }
}
```

**Notes**

- Matching is case-insensitive.
- The specified brand must match an existing brand name exactly.
- Alternatives are matched using `generic_name`.
- The `id` field in the `drug` object represents the drug's position in the loaded CSV array (zero-based), not its `brand_id`.

**Error Response**

```json
{
  "error": "Drug not found"
}
```

## 3.5 Get Drug Alternatives by ID

Retrieve alternative brands using a drug's brand ID.

By default, alternatives are matched using the generic name only. The `strong_match` parameter can be used to require matching dosage forms and strengths.

**Endpoint**

```http
GET /api/drugs/:id/alternatives
```

**Path Parameters**

| Parameter | Type | Required | Description |
|---|---|---|---|
| id | Integer | Yes | Drug brand ID |

**Query Parameters**

| Parameter | Type | Required | Default | Description |
|---|---|---|---|---|
| strong_match | Integer | No | 0 | Set to `1` to enable strict matching |
| page | Integer | No | 1 | Page number |
| limit | Integer | No | 20 | Number of records per page (maximum 100) |

**Example Requests**

Default matching:

```http
GET /api/drugs/123/alternatives
```

Strict matching:

```http
GET /api/drugs/123/alternatives?strong_match=1
```

**Example Response**

```json
{
  "drug": {
    "brand_id": 123,
    "brand_name": "Napa",
    "generic_name": "Paracetamol",
    "dosage_form": "Tablet",
    "strength": "500 mg"
  },
  "alternatives": [
    {
      "brand_id": 124,
      "brand_name": "Ace",
      "generic_name": "Paracetamol",
      "dosage_form": "Tablet",
      "strength": "500 mg",
      "unit_price": 1.50
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 5,
    "total_pages": 1,
    "has_next_page": false,
    "has_previous_page": false
  }
}
```

**Matching Rules**

| Mode | Matching Criteria |
|---|---|
| Default (`strong_match=0`) | Same generic name |
| Strict (`strong_match=1`) | Same generic name, dosage form, and strength |

---

# 4. Generics

## 4.1 Get Generic by ID

Retrieve generic medicine information using its generic ID.

**Endpoint**

```http
GET /api/generics/:id
```

**Path Parameters**

| Parameter | Type | Required | Description |
|---|---|---|---|
| id | Integer | Yes | Generic ID |

**Query Parameters**

| Parameter | Type | Required | Default | Description |
|---|---|---|---|---|
| markdown | Integer | No | 0 | Set to `1` to convert HTML fields into Markdown |

**Example Requests**

Without Markdown conversion:

```http
GET /api/generics/123
```

With Markdown conversion:

```http
GET /api/generics/123?markdown=1
```

**Example Response**

```json
{
  "generic_id": 123,
  "generic_name": "Paracetamol",
  "indications": "Used for the relief of mild to moderate pain and fever.",
  "contraindications": "..."
}
```

## 4.2 Get Generic by Name

Retrieve generic medicine information using its exact generic name.

**Endpoint**

```http
GET /api/generics
```

**Query Parameters**

| Parameter | Type | Required | Default | Description |
|---|---|---|---|---|
| generic_name | String | Yes | - | Exact generic name |
| markdown | Integer | No | 0 | Set to `1` to convert HTML fields into Markdown |

**Example Requests**

Without Markdown conversion:

```http
GET /api/generics?generic_name=Paracetamol
```

With Markdown conversion:

```http
GET /api/generics?generic_name=Paracetamol&markdown=1
```

**Example Response**

```json
{
  "generic_id": 123,
  "generic_name": "Paracetamol",
  "indications": "Used for the relief of mild to moderate pain and fever.",
  "contraindications": "..."
}
```

**Notes**

- Generic name matching is case-insensitive.
- The entire generic name must match.
- When `markdown=1` is provided, HTML content in string fields is converted into Markdown.

---

# 5. Pagination

The following endpoints support pagination:

- `GET /api/drugs`
- `GET /api/drugs/search`
- `GET /api/drugs/alternatives`
- `GET /api/drugs/:id/alternatives`

**Pagination Parameters**

| Parameter | Default | Minimum | Maximum |
|---|---:|---:|---:|
| page | 1 | 1 | No fixed maximum |
| limit | 20 | 1 | 100 |

**Pagination Response Object**

```json
{
  "page": 1,
  "limit": 20,
  "total": 100,
  "total_pages": 5,
  "has_next_page": true,
  "has_previous_page": false
}
```

---

# 6. Error Handling

The API uses standard HTTP status codes.

| Status Code | Description |
|---|---|
| 200 | Request successful |
| 400 | Missing or invalid required query parameter |
| 401 | API key is missing |
| 403 | API key is invalid |
| 404 | Drug or generic not found |
| 500 | Internal server error |

**Common Error Responses**

Missing required query parameter:

```json
{
  "error": "brand_name query parameter is required"
}
```

Drug not found:

```json
{
  "error": "Drug not found"
}
```

Generic not found:

```json
{
  "error": "Generic not found"
}
```

---

# 7. Additional Information

### Unit Price

The `unit_price` field is calculated from the medicine's `package_container` field.

If a price cannot be extracted, the API returns `0.00`.

### Case Sensitivity

Drug brand searches, drug alternative matching, and generic name matching are case-insensitive.

### CORS

Cross-Origin Resource Sharing (CORS) is enabled, allowing requests from different origins.

### Content Type

All API responses use JSON, except the root documentation endpoint (`GET /`), which serves an HTML-rendered version of the Markdown documentation.

---

# 8. Endpoint Summary

| Method | Endpoint | Authentication |
|---|---|---|
| GET | `/` | Public |
| GET | `/health` | Public |
| GET | `/api/drugs` | API Key |
| GET | `/api/drugs/:id` | API Key |
| GET | `/api/drugs/search` | API Key |
| GET | `/api/drugs/alternatives` | API Key |
| GET | `/api/drugs/:id/alternatives` | API Key |
| GET | `/api/generics/:id` | API Key |
| GET | `/api/generics` | API Key |

---

**End of Documentation**