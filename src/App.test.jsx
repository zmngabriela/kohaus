import { visitLocalTime } from './lib/visitTime'
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import App, { fetchPublishedProperties, saveDashboardProperty, updateDashboardProperty } from './App'

async function selectRecordAction(user, card, action) {
  await user.click(within(card).getByRole('button', { name: /More options/ }))
  await user.click(within(card).getByText(action))
}

const PROPERTY_FIXTURES = [
  {
    id: 'test-eixample', createdAt: '2026-08-20T10:00:00.000Z', title: 'Bright Eixample apartment with terrace and editorial rhythm.',
    reference: 'TEST-BCN-1', operation: 'comprar', destination: 'barcelona', type: 'apartamento', priceLabel: '€1.85M',
    priceValue: 1850000, surface: 132, rooms: 3, bathrooms: 2, status: 'active', observations: '', history: [], extras: ['terraza', 'vistas'], photos: [], portalPublications: [],
  },
  {
    id: 'test-costa-brava', createdAt: '2026-08-20T10:05:00.000Z', title: 'Costa Brava villa.', reference: 'TEST-CBR-2',
    operation: 'comprar', destination: 'costa-brava', type: 'villa', priceLabel: '€3.4M', priceValue: 3400000,
    surface: 280, rooms: 4, bathrooms: 3, status: 'active', observations: '', history: [], extras: ['jardin', 'piscina'], photos: [], portalPublications: [],
  },
  {
    id: 'test-lisbon', createdAt: '2026-08-20T10:10:00.000Z', title: 'Lisbon loft.', reference: 'TEST-LIS-3',
    operation: 'alquilar', destination: 'portugal', type: 'loft', priceLabel: '€4,900 / month', priceValue: 4900,
    surface: 104, rooms: 2, bathrooms: 1, status: 'active', observations: '', history: [], extras: [], photos: [], portalPublications: [],
  },
]

function renderApp(search = '/?view=catalogo&lang=en&op=comprar&dest=todos') {
  window.history.replaceState({}, '', search)
  return render(<App />)
}

function getListingCards(container) {
  return container.querySelectorAll('.listing-card')
}

beforeEach(() => {
  window.localStorage.clear()
  window.localStorage.setItem('kohaus-dashboard-properties-v1', JSON.stringify(PROPERTY_FIXTURES))
  window.history.replaceState({}, '', '/')
})

describe('KOHAUS app regressions', () => {
  it.each(['comprar', 'alquilar'])('cleans catalog parameters when returning home from %s', async operation => {
    const user = userEvent.setup()
    renderApp(`/?view=catalogo&lang=en&op=${operation}&dest=barcelona&ref=TEST`)
    await user.click(screen.getByRole('link', {name:'KOHAUS Real Estate'}))
    expect(window.location.pathname + window.location.search).toBe('/?lang=en')
    await user.click(screen.getByRole('link', {name:'Rent',exact:true}))
    expect(new URLSearchParams(window.location.search).get('op')).toBe('alquilar')
    expect(new URLSearchParams(window.location.search).get('view')).toBe('catalogo')
  })

  it('opens destinations with buy and rent together and switches operation without losing the city', async () => {
    const user = userEvent.setup()
    window.localStorage.setItem('kohaus-dashboard-properties-v1', JSON.stringify([
      ...PROPERTY_FIXTURES,
      { ...PROPERTY_FIXTURES[2], id: 'barcelona-rent', destination: 'barcelona', title: 'Barcelona rental' },
    ]))
    const { container } = renderApp('/?lang=en')
    const tile = container.querySelector('.location-tile')
    expect(tile).toHaveAttribute('href', '?view=catalogo&op=all&dest=barcelona&lang=en')
    await user.click(tile)
    await waitFor(() => expect(getListingCards(container)).toHaveLength(2))
    expect(window.location.search).toContain('op=all')
    const operation = screen.getByRole('button', { name: 'Operation' })
    await user.click(operation)
    await user.click(within(screen.getByRole('listbox')).getByRole('button', { name: 'Rent', exact: true }))
    expect(getListingCards(container)).toHaveLength(1)
    expect(screen.getByText('Barcelona rental')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Destination' })).toHaveTextContent('Barcelona')
    await user.click(operation)
    await user.click(within(screen.getByRole('listbox')).getByRole('button', { name: 'Buy', exact: true }))
    expect(getListingCards(container)).toHaveLength(1)
    expect(screen.getByText(PROPERTY_FIXTURES[0].title)).toBeInTheDocument()
  })

  it('shows properties from custom cities when opening buy without a destination', async () => {
    window.localStorage.setItem('kohaus-dashboard-properties-v1', JSON.stringify([...PROPERTY_FIXTURES, {...PROPERTY_FIXTURES[0],id:'hospitalet',reference:'KH0115',destination:'Hospitalet',title:'Hospitalet property'}]))
    const {container}=renderApp('/?view=catalogo&lang=en&op=comprar')
    await waitFor(()=>expect(getListingCards(container)).toHaveLength(3))
    expect(screen.getByText('Hospitalet property')).toBeInTheDocument()
  })
  it('filters a custom city without restricting it to the original destination list', async () => {
    window.localStorage.setItem('kohaus-dashboard-properties-v1', JSON.stringify([...PROPERTY_FIXTURES, {...PROPERTY_FIXTURES[0],id:'hospitalet',reference:'KH0115',destination:'Hospitalet',title:'Hospitalet property'}]))
    const {container}=renderApp('/?view=catalogo&lang=en&op=comprar&dest=hospitalet')
    await waitFor(()=>expect(getListingCards(container)).toHaveLength(1))
    expect(screen.getByText('Hospitalet property')).toBeInTheDocument()
  })

  it('includes regional towns when opening the Costa Brava destination', async () => {
    localStorage.setItem('kohaus-dashboard-properties-v1', JSON.stringify([
      ...PROPERTY_FIXTURES,
      {...PROPERTY_FIXTURES[0],id:'palamos',destination:'Palamós',title:'Palamos home'},
      {...PROPERTY_FIXTURES[0],id:'begur',destination:'Begur',title:'Begur home'},
    ]))
    const {container}=renderApp('/?view=catalogo&lang=en&op=comprar&dest=costa-brava')
    await waitFor(()=>expect(getListingCards(container)).toHaveLength(3))
    expect(screen.getByText('Palamos home')).toBeInTheDocument()
    expect(screen.getByText('Begur home')).toBeInTheDocument()
    expect(screen.queryByText(PROPERTY_FIXTURES[0].title)).not.toBeInTheDocument()
  })

  it('shows the site footer on public pages and the CRM footer in the dashboard', () => {
    const routes = [
      '/?lang=en',
      '/?view=catalogo&lang=en&op=comprar&dest=todos',
      '/?view=captacion&lang=en',
      '/?view=anuncio&lang=en&id=test-eixample',
      '/?view=dashboard&section=properties&lang=en',
    ]

    routes.forEach((route) => {
      const { container, unmount } = renderApp(route)

      expect(container.querySelectorAll('.site-footer')).toHaveLength(1)
      if (route.includes('view=dashboard')) {
        expect(container.querySelector('.crm-footer')).toBeInTheDocument()
        expect(screen.getByRole('navigation', { name: 'CRM links' })).toBeInTheDocument()
      } else {
        expect(screen.getByText('hola@kohausrealestate.com')).toBeInTheDocument()
      }

      unmount()
    })
  })

  it('opens the owner form from the header shortcut and keeps navigation concise', async () => {
    const user = userEvent.setup()
    renderApp('/?lang=en')

    expect(screen.queryByRole('link', { name: 'Destinations' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Language' })).toHaveTextContent('English')
    await user.click(screen.getByRole('link', { name: 'Owners' }))

    await waitFor(() => {
      expect(window.location.search).toContain('view=captacion')
    })
    expect(screen.getByRole('heading', { name: 'Thinking about renting or selling your property?' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Type of operation' })).toHaveTextContent('Select an option')
    expect(screen.getByRole('button', { name: 'How did you hear about us' })).toHaveTextContent('Select an option')
  })

  it('opens the rental catalog from the header rent button', async () => {
    const user = userEvent.setup()
    renderApp('/?lang=en')

    await user.click(screen.getByRole('link', { name: 'Rent' }))

    await waitFor(() => {
      expect(window.location.search).toContain('view=catalogo')
      expect(window.location.search).toContain('op=alquilar')
    })

    expect(await screen.findByText('Rent our main destinations.')).toBeInTheDocument()
    expect(screen.getByText('1 selected properties')).toBeInTheDocument()
    const destinationTrigger = screen.getByRole('button', { name: 'Destination' })
    expect(destinationTrigger).toHaveTextContent('All')
    expect(window.getComputedStyle(destinationTrigger.querySelector('.custom-select-trigger-label')).display).not.toBe('none')
  })

  it('keeps the same type options when the language changes and only translates labels', async () => {
    const user = userEvent.setup()
    renderApp('/?view=catalogo&lang=en&op=comprar&dest=todos')

    await user.click(screen.getByRole('button', { name: 'Filters' }))
    await user.click(screen.getByRole('button', { name: 'Type' }))
    expect(screen.getAllByRole('button', { name: 'Apartment' })).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Villa' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Loft' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'House' })).not.toBeInTheDocument()
    await user.click(document.body)

    await user.click(screen.getByRole('button', { name: 'Language' }))
    await user.click(screen.getByRole('button', { name: 'Português' }))

    await user.click(screen.getByRole('button', { name: 'Tipo' }))
    expect(screen.getAllByRole('button', { name: 'Apartamento' })).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Vila' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Loft' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Moradia' })).not.toBeInTheDocument()
  })

  it('filters the catalog with multi-select extras', async () => {
    const user = userEvent.setup()
    const { container } = renderApp('/?view=catalogo&lang=en&op=comprar&dest=todos')

    await waitFor(() => {
      expect(getListingCards(container)).toHaveLength(2)
    })

    await user.click(screen.getByRole('button', { name: 'Filters' }))
    await user.click(screen.getByRole('button', { name: 'Extras' }))
    await user.click(screen.getByRole('button', { name: 'Terrace' }))
    await user.click(screen.getByRole('button', { name: 'Views' }))

    await waitFor(() => {
      expect(getListingCards(container)).toHaveLength(1)
    })

    expect(screen.getByText('Bright Eixample apartment with terrace and editorial rhythm.')).toBeInTheDocument()
  })

  it('filters the catalog by a price range inside the dropdown', async () => {
    const user = userEvent.setup()
    const { container } = renderApp('/?view=catalogo&lang=en&op=comprar&dest=todos')

    await waitFor(() => {
      expect(getListingCards(container)).toHaveLength(2)
    })

    await user.click(screen.getByRole('button', { name: 'Filters' }))
    const priceTrigger = screen.getByRole('button', { name: 'Price' })
    await user.click(priceTrigger)

    const priceDialog = screen.getByRole('dialog', { name: 'Price' })
    expect(priceDialog).toHaveClass('catalog-price-menu')
    await user.type(within(priceDialog).getByPlaceholderText('Max EUR'), '2000000')
    await user.click(document.body)

    await waitFor(() => {
      expect(getListingCards(container)).toHaveLength(1)
    })

    expect(screen.getByRole('button', { name: 'Price' })).toHaveTextContent('<= 2M')
    expect(screen.getByText('Bright Eixample apartment with terrace and editorial rhythm.')).toBeInTheDocument()
  })

  it('filters the catalog by minimum bathrooms', async () => {
    const user = userEvent.setup()
    const { container } = renderApp('/?view=catalogo&lang=en&op=comprar&dest=todos')

    await waitFor(() => {
      expect(getListingCards(container)).toHaveLength(2)
    })

    await user.click(screen.getByRole('button', { name: 'Filters' }))
    await user.click(screen.getByRole('button', { name: 'Bathrooms' }))
    await user.click(screen.getByRole('button', { name: '3+' }))

    await waitFor(() => {
      expect(getListingCards(container)).toHaveLength(1)
    })
    expect(screen.getByText('Costa Brava villa.')).toBeInTheDocument()
  })

  it('requires room counts only for public properties', async () => {
    const user = userEvent.setup()
    renderApp('/?view=dashboard&section=properties&lang=en')
    await user.click(screen.getByRole('button', {name:'New property'}))
    const rooms = screen.getByLabelText('Bedrooms')
    const bathrooms = screen.getByLabelText('Bathrooms')
    await user.clear(rooms)
    await user.clear(bathrooms)
    expect(rooms).toBeRequired()
    expect(bathrooms).toBeRequired()
    const offMarket = screen.getByRole('checkbox', {name:/Off-market/})
    await user.click(offMarket)
    expect(rooms).not.toBeRequired()
    expect(bathrooms).not.toBeRequired()
    expect(rooms.checkValidity()).toBe(true)
    expect(bathrooms.checkValidity()).toBe(true)
    await user.click(offMarket)
    expect(rooms).toBeRequired()
    expect(bathrooms).toBeRequired()
  })

  it('creates and updates a dashboard property in local mode', async () => {
    const user = userEvent.setup()
    renderApp('/?view=dashboard&section=properties&lang=en')

    await user.click(screen.getByRole('button', { name: 'New property' }))

    expect(screen.getByLabelText('Country')).toHaveValue('Spain')
    expect(screen.getAllByLabelText('City / municipality')).toHaveLength(1)
    expect(screen.queryByLabelText('Municipality')).not.toBeInTheDocument()
    const titleInput = screen.getByLabelText('Title')
    const priceValueInput = screen.getByLabelText('Price')
    const surfaceInput = screen.getByLabelText('Area m²')
    const roomsInput = screen.getByLabelText('Bedrooms')
    const bathroomsInput = screen.getByLabelText('Bathrooms')
    const observationsInput = screen.getByLabelText('Notes')

    await user.click(screen.getByRole('button', { name: 'Type' }))
    const propertyTypeList = screen.getByRole('listbox')
    expect(within(propertyTypeList).getAllByRole('button', { name: 'Villa' })).toHaveLength(1)
    expect(within(propertyTypeList).getByRole('button', { name: 'Duplex' })).toBeInTheDocument()
    expect(within(propertyTypeList).getByRole('button', { name: 'Studio' })).toBeInTheDocument()
    await user.click(within(propertyTypeList).getByRole('button', { name: 'Studio' }))

    await user.type(titleInput, 'Barcelona penthouse for investor matching')
    await user.type(priceValueInput, '2100000')
    await user.type(surfaceInput, '146')
    await user.type(roomsInput, '3')
    await user.type(bathroomsInput, '2')
    await user.type(observationsInput, 'Created from the dashboard test flow.')
    const propertyFormElement = screen.getAllByRole('button', { name: 'Add new property' })[0].closest('form')
    expect(screen.getAllByRole('button', { name: 'Back to properties' })).toHaveLength(2)
    fireEvent.submit(propertyFormElement)
    fireEvent.submit(propertyFormElement)
    fireEvent.submit(propertyFormElement)

    expect(await screen.findByText('Barcelona penthouse for investor matching')).toBeInTheDocument()
    expect(screen.getAllByText('Barcelona penthouse for investor matching')).toHaveLength(1)
    const createdPropertyCard = screen.getByText('Barcelona penthouse for investor matching').closest('.dashboard-property-card')
    expect(createdPropertyCard?.querySelector('.crm-record-copy > p')).toHaveTextContent(/^KH[0-9]{4,}/)

    await selectRecordAction(user, createdPropertyCard, 'Edit')

    expect(screen.queryByText('Update the property file without leaving the dashboard.')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Edit property', level: 1 })).toBeInTheDocument()
    const propertyActionRows = document.querySelectorAll('.property-editor-actions')
    expect(propertyActionRows).toHaveLength(2)
    for (const actionRow of propertyActionRows) {
      expect([...actionRow.querySelectorAll('button')].map(button => button.textContent)).toEqual(['Delete property', 'Save changes'])
    }
    expect(propertyActionRows[1].parentElement.nextElementSibling).toHaveClass('property-editor-bottom-back')
    expect(within(propertyActionRows[1].parentElement.nextElementSibling).getByRole('button', { name: 'Back to properties' })).toBeInTheDocument()

    const editTitleInput = screen.getByLabelText('Title')
    const editObservationsInput = screen.getByLabelText('Notes')
    await user.clear(editTitleInput)
    await user.type(editTitleInput, 'Barcelona penthouse updated from dashboard')
    await user.clear(editObservationsInput)
    await user.type(editObservationsInput, 'Updated from the dashboard test flow.')
    await user.click(screen.getAllByRole('button', { name: 'Save changes' })[0])

    expect(await screen.findByText('Barcelona penthouse updated from dashboard')).toBeInTheDocument()
    expect(await screen.findByText('Property updated successfully.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Dismiss notification' }))
    expect(screen.queryByText('Property updated successfully.')).not.toBeInTheDocument()
    expect(screen.queryByText('Updated from the dashboard test flow.')).not.toBeInTheDocument()
    await selectRecordAction(user, screen.getByText('Barcelona penthouse updated from dashboard').closest('article'), 'Edit')
    expect(screen.getByLabelText('Notes')).toHaveValue('Updated from the dashboard test flow.')
  }, 15000)

  it('promotes the KOHAUS Selection label on property details', async () => {
    renderApp('/?view=anuncio&lang=en&id=test-eixample')

    expect(await screen.findByRole('heading', { name: 'KOHAUS Selection', level: 2 })).toBeInTheDocument()
    expect(screen.queryByText('A home with character, chosen with care.')).not.toBeInTheDocument()
    expect(screen.queryByText('A property selected for its value, context and potential.')).not.toBeInTheDocument()
  })

  it('replaces the repeated lower description with structured property details', async () => {
    const detailedProperty = {
      ...PROPERTY_FIXTURES[0],
      observations: 'A singular home with a long editorial description.',
      portalData: {
        province: 'Barcelona', municipality: 'Barcelona', neighborhood: "L'Esquerra de l'Eixample",
        condition: 'Excellent', floor: '9', numberOfFloors: '10', orientation: 'Exterior',
        usefulSurface: '126', builtSurface: '132', nearShops: true, nearPublicTransport: true,
      },
    }
    window.localStorage.setItem('kohaus-dashboard-properties-v1', JSON.stringify([detailedProperty]))
    renderApp('/?view=anuncio&lang=en&id=test-eixample')

    expect(await screen.findByText('Property details')).toBeInTheDocument()
    expect(screen.getByText("L'Esquerra de l'Eixample")).toBeInTheDocument()
    expect(screen.getByText('Number of floors')).toBeInTheDocument()
    expect(screen.getByText('Public transport')).toBeInTheDocument()
    expect(screen.getAllByText('A singular home with a long editorial description.')).toHaveLength(1)
  })

  it('creates a dashboard lead from the property information form', async () => {
    const user = userEvent.setup()
    renderApp('/?view=anuncio&lang=en&id=test-eixample')

    expect(await screen.findByRole('heading', { name: 'Would you like to know more about this property?' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Request information' })).toHaveAttribute('href', '#contacto')

    await user.type(screen.getByLabelText('Name*'), 'Ana')
    await user.type(screen.getByLabelText('Surname*'), 'Silva')
    await user.type(screen.getByLabelText('Phone*'), '+34 600 000 000')
    await user.type(screen.getByLabelText('Email*'), 'ana@example.com')
    await user.type(screen.getByLabelText('What would you like to know?'), 'Is the property available for a visit?')
    await user.click(screen.getByLabelText('I have read and accept the legal notice and privacy policy'))
    await user.click(screen.getByRole('button', { name: 'Send enquiry' }))

    expect(await screen.findByText('Thank you. We have received your enquiry and will be in touch.')).toBeInTheDocument()
    const savedLead = JSON.parse(window.localStorage.getItem('kohaus-owner-leads-v1'))[0]
    expect(savedLead).toMatchObject({
      name: 'Ana',
      surname: 'Silva',
      operation: 'comprar',
      source: 'property_request',
    })
    expect(savedLead.comments).toContain('TEST-BCN-1')
    expect(savedLead.comments).toContain('Is the property available for a visit?')
  })

  it('collects preferences from a closed listing in the existing enquiry form', async () => {
    const user = userEvent.setup()
    window.localStorage.setItem('kohaus-dashboard-properties-v1', JSON.stringify([{...PROPERTY_FIXTURES[0],status:'closed'}]))
    renderApp('/?view=anuncio&lang=en&id=test-eixample')
    const link = await screen.findByRole('link',{name:'Find something similar'})
    expect(link).toHaveAttribute('href','#contacto')
    await user.click(link)
    const form = within(document.getElementById('contacto'))
    expect(form.getByRole('heading',{name:'What kind of property are you looking for?'})).toBeInTheDocument()
    for(const [field,value] of [['Name*','Ana'],['Surname*','Silva'],['Phone*','123456789'],['Email*','ana@example.com'],['What matters most to you?','Two bedrooms']]) await user.type(form.getByLabelText(field),value)
    await user.click(form.getByRole('checkbox'))
    await user.click(form.getByRole('button',{name:'Send message'}))
    const [lead] = JSON.parse(localStorage.getItem('kohaus-owner-leads-v1'))
    expect(lead).toMatchObject({source:'similar-property', language:'en',operation:'comprar'})
    expect(lead.comments).toContain('TEST-BCN-1')
    expect(lead.comments).toContain('Two bedrooms')
  })

  it('removes an existing property photo when the edited property is saved', async () => {
    const user = userEvent.setup()
    const propertyWithPhoto = {
      ...PROPERTY_FIXTURES[0],
      photos: [{ id: 'photo-existing-1', name: 'living-room.jpg', url: 'https://example.com/living-room.jpg' }],
    }
    window.localStorage.setItem('kohaus-dashboard-properties-v1', JSON.stringify([propertyWithPhoto]))
    renderApp('/?view=dashboard&section=properties&lang=en')

    const card = (await screen.findByText(propertyWithPhoto.title)).closest('article')
    await selectRecordAction(user, card, 'Edit')
    const removeButton = await screen.findByRole('button', { name: 'Remove photo: living-room.jpg' })
    await user.click(removeButton)

    expect(screen.queryByRole('button', { name: 'Remove photo: living-room.jpg' })).not.toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'Save changes' })[0])

    await screen.findByText(propertyWithPhoto.title)
    const savedProperties = JSON.parse(window.localStorage.getItem('kohaus-dashboard-properties-v1'))
    expect(savedProperties[0].photos).toEqual([])
    await selectRecordAction(user, screen.getByText(propertyWithPhoto.title).closest('article'), 'Internal history')
    expect(await screen.findByText('Before: living-room.jpg')).toBeInTheDocument()
    expect(screen.getAllByText('After: —').length).toBeGreaterThan(0)
  })

  it('creates selected portal publications as drafts from the property editor', async () => {
    const user = userEvent.setup()
    renderApp('/?view=dashboard&section=properties&lang=en')

    await user.click(screen.getByRole('button', { name: 'New property' }))

    await user.type(screen.getByLabelText('Title'), 'Portal-ready townhouse')
    await user.type(screen.getByLabelText('Price'), '980000')
    await user.type(screen.getByLabelText('Area m²'), '120')
    await user.type(screen.getByLabelText('Bedrooms'), '2')
    await user.type(screen.getByLabelText('Bathrooms'), '1')
    await user.click(screen.getByText('Publish to portals'))
    await user.click(screen.getByRole('checkbox', { name: /Fotocasa/ }))
    await user.click(screen.getAllByRole('button', { name: 'Add new property' })[0])

    expect(await screen.findByText('Portal-ready townhouse')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Portals' }))

    expect(screen.getByText('Portal-ready townhouse')).toBeInTheDocument()
    const channels = document.querySelector('.portal-channel-list')
    expect(channels).toHaveTextContent('Fotocasa')
    expect(channels).toHaveTextContent('Draft')
    expect(screen.queryByRole('button', { name: /Copy title/ })).not.toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'Manage' }).find(button => button.closest('.dashboard-portal-card')?.textContent?.includes('Portal-ready townhouse')))
    expect(screen.getAllByText('Draft').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Fotocasa').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Publish · API pending' })).toBeDisabled()
  })

  it('navigates between the calendar and histories and edits a filtered visit', async () => {
    window.localStorage.setItem('kohaus-dashboard-visits-v1', JSON.stringify([
      {
        id: 'visit-calendar-test',
        scheduledAt: '2026-09-12T10:00:00.000Z',
        durationMinutes: 60,
        status: 'scheduled',
        location: 'Barcelona',
        notes: '',
        history: [],
      },
    ]))

    renderApp('/?view=dashboard&section=visits&lang=en')

    const user = userEvent.setup()
    expect(screen.getByRole('region', { name: 'Visits and tasks calendar' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Task history' }))
    expect(screen.getByRole('heading', { name: 'Task history' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Back to calendar' }))
    await user.click(screen.getByRole('button', { name: 'Visit history' }))
    expect(screen.getByRole('heading', { name: 'Visit history' })).toBeVisible()
    const calendarLink = await screen.findByText('Add to calendar')
    expect(calendarLink).toHaveClass('dashboard-calendar-link')
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '01/09/2026' } })
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '11/09/2026' } })
    expect(screen.queryByText('Edit visit')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '12/09/2026' } })
    await user.click(screen.getByRole('button', { name: /More options/ }))
    await user.click(screen.getByText('Edit visit'))
    const editor = screen.getByRole('dialog', { name: 'Edit visit' })
    expect(within(editor).getByLabelText(/Europe\/Madrid/)).toHaveValue('2026-09-12T12:00')
    await user.click(within(editor).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Visit history' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Dashboard', exact:true }))
    await user.click(screen.getByRole('button', { name:'Monthly calendar' }))
    expect(screen.getByRole('region', { name:'Visits and tasks calendar' })).toBeVisible()
    await user.click(screen.getByRole('button', { name:'Weekly calendar' }))
    expect(screen.getByRole('group', { name:'Agenda week' })).toBeVisible()
  })

  it('opens a lead in its own page and returns to the leads list', async () => {
    localStorage.setItem('kohaus-owner-leads-v1', JSON.stringify([{
      id:'lead-page', name:'ANA', surname:'SILVA', createdAt:'2026-11-25T10:00:00Z',
      operation:'comprar', source:'property_request', status:'nuevo', comments:'Interested in a viewing',
    }]))
    renderApp('/?view=dashboard&section=leads&lang=en')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name:'Manage' }))
    expect(screen.getByRole('heading', { name:'Ana Silva', level:1 })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name:'Back to leads' }))
    expect(screen.getByRole('heading', { name:'Leads' })).toBeInTheDocument()
  })

  it('creates and updates a dashboard client in local mode', async () => {
    const user = userEvent.setup()
    renderApp('/?view=dashboard&section=clients&lang=en')

    await user.click(screen.getByRole('button', { name: 'New client' }))

    expect(screen.getByRole('heading', { name: 'New client' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const clientPage = screen.getByRole('main')
    await user.type(within(clientPage).getByLabelText('Name'), 'Maya')
    await user.type(within(clientPage).getByLabelText('Surname'), 'Costa')
    await user.type(within(clientPage).getByLabelText('Phone'), '+34 600 111 222')
    await user.type(within(clientPage).getByLabelText('Email'), 'maya@example.com')
    await user.type(within(clientPage).getByLabelText('Minimum budget'), '1500000')
    await user.type(within(clientPage).getByLabelText('Maximum budget'), '2200000')
    await user.type(within(clientPage).getByLabelText('Internal notes'), 'Interested in Barcelona and quick closings.')
    await user.click(within(clientPage).getByRole('button', { name: 'Save client' }))

    expect(await screen.findByText('Maya Costa')).toBeInTheDocument()
    expect(screen.getByText(/\+34 600 111 222/)).toBeInTheDocument()

    const clientCard = screen.getByText('Maya Costa').closest('.dashboard-client-card')
    await selectRecordAction(user, clientCard, 'Edit client')

    expect(screen.getByRole('heading', { name: 'Edit client' })).toBeInTheDocument()
    const editPage = screen.getByRole('main')
    const notesInput = within(editPage).getByLabelText('Internal notes')
    await user.clear(notesInput)
    await user.type(notesInput, 'Qualified and ready for curated options.')
    await user.click(within(editPage).getByRole('button', { name: 'Update client' }))

    expect(screen.queryByText('Qualified and ready for curated options.')).not.toBeInTheDocument()
    await selectRecordAction(user, screen.getByText('Maya Costa').closest('article'), 'Edit client')
    expect(within(screen.getByRole('main')).getByLabelText('Internal notes')).toHaveValue('Qualified and ready for curated options.')

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    await user.click(within(screen.getByRole('main')).getByRole('button', { name: 'Delete client' }))
    expect(await screen.findByText('Client deleted.')).toBeInTheDocument()
    expect(screen.queryByText('Maya Costa')).not.toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem('kohaus-dashboard-clients-v1'))).toEqual([])
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Maya Costa'))
    confirm.mockRestore()
  })

  it('persists a property through Supabase and reloads the database result', async () => {
    const insertedRow = {
      id: 'property-db-1', created_at: '2026-09-09T18:00:00.000Z', title: 'Database property', reference: 'KH-000002',
      operation: 'comprar', destination: 'barcelona', type: 'studio', price_label: null, price_value: null,
      surface: 90, rooms: 2, bathrooms: 1, status: 'active', observations: '', history: [], photos: [], portal_publications: [],
    }
    const insert = vi.fn().mockResolvedValue({ error: null })
    const order = vi.fn().mockResolvedValue({ data: [insertedRow], error: null })
    const database = {
      from: vi.fn()
        .mockReturnValueOnce({ insert })
        .mockReturnValueOnce({ select: vi.fn(() => ({ order })) }),
    }

    const result = await saveDashboardProperty({
      title: 'Database property', reference: '', operation: 'comprar', destination: 'barcelona', type: 'apartamento',
      priceLabel: '', priceValue: '', surface: '90', rooms: '2', status: 'active', observations: '',
      publishToPortals: false, selectedPortals: [],
    }, [], database, true)

    expect(insert).toHaveBeenCalledOnce()
    expect(insert.mock.calls[0][0]).not.toHaveProperty('price_label')
    expect(insert).toHaveBeenCalledWith(expect.not.objectContaining({
      id: expect.anything(),
      reference: expect.anything(),
    }))
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ price_value: null }))
    expect(result).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'property-db-1', reference: 'KH-000002' })]))
  })

  it('loads published properties without coupling the query to newly added columns', async () => {
    const rowFromOlderSchema = {
      id: 'property-db-old-schema', created_at: '2026-09-09T18:00:00.000Z', title: 'Existing property', reference: 'KH-000001',
      operation: 'comprar', destination: 'barcelona', type: 'apartamento', price_label: '€900K', price_value: 900000,
      surface: 90, rooms: 2, status: 'active', observations: '', history: [], photos: [], portal_publications: [],
    }
    const order = vi.fn().mockResolvedValue({ data: [rowFromOlderSchema], error: null })
    const eq = vi.fn(() => ({ order }))
    const select = vi.fn(() => ({ eq, in: eq }))
    const database = { from: vi.fn(() => ({ select })) }

    const result = await fetchPublishedProperties(database, true)

    expect(select).toHaveBeenCalledWith('*')
    expect(result).toEqual([
      expect.objectContaining({ id: 'property-db-old-schema', bathrooms: 0 }),
    ])
  })

  it('does not pretend a property was saved when Supabase rejects the insert', async () => {
    const database = {
      from: vi.fn(() => ({ insert: vi.fn().mockResolvedValue({ error: new Error('RLS denied insert') }) })),
    }

    await expect(saveDashboardProperty({
      title: 'Rejected property', reference: 'KH-FAIL-1', operation: 'comprar', destination: 'barcelona', type: 'apartamento',
      priceLabel: '€1M', priceValue: '1000000', surface: '100', rooms: '2', status: 'active', observations: '',
      publishToPortals: false, selectedPortals: [],
    }, [], database, true)).rejects.toThrow('RLS denied insert')
  })

  it('persists property updates through Supabase before reloading', async () => {
    const update = vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) }))
    const order = vi.fn().mockResolvedValue({ data: [], error: null })
    const database = {
      from: vi.fn()
        .mockReturnValueOnce({ update })
        .mockReturnValueOnce({ select: vi.fn(() => ({ order })) }),
    }

    await updateDashboardProperty('property-db-1', { title: 'Updated in DB' }, database, true)

    expect(update).toHaveBeenCalledWith({ title: 'Updated in DB' })
  })
})

it('lists opportunities, persists bathroom and feature criteria, and recalculates after editing', async () => {
  const user = userEvent.setup()
  window.localStorage.setItem('kohaus-dashboard-clients-v1', JSON.stringify([{
    id: 'c-opportunity', name: 'Ana', surname: 'Silva', phone: '+34 612345678', email: 'ana@example.com',
    operation: 'comprar', destinations: ['barcelona'], types: ['apartamento'], budgetMin: 0, budgetMax: 2000000,
    minRooms: 2, minBathrooms: 2, minSurface: 0, requiredExtras: ['terraza'], status: 'qualified', notes: '', history: [],
  }]))
  renderApp('/?view=dashboard&section=opportunities&lang=en')
  expect(await screen.findByRole('heading', { name: 'Ana Silva' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Send a WhatsApp message' })).toHaveAttribute('href', 'https://wa.me/34612345678')
  await user.click(screen.getByRole('button', { name: 'Edit client' }))
  const bathrooms = screen.getByLabelText('Minimum bathrooms')
  expect(bathrooms).toHaveValue(2)
  await user.clear(bathrooms)
  await user.type(bathrooms, '3')
  await user.click(screen.getByRole('button', { name: 'Update client' }))
  await waitFor(() => {
    const client = JSON.parse(localStorage.getItem('kohaus-dashboard-clients-v1'))[0]
    expect(client.minBathrooms).toBe(3)
    expect(client.requiredExtras).toEqual(['terraza'])
  })
  await user.click(screen.getByRole('button', { name: 'Opportunities' }))
  expect(await screen.findByText(/No opportunities right now/)).toBeInTheDocument()
})

it('shows every matching property for one client with its own photo', async () => {
  const property = PROPERTY_FIXTURES[0]
  window.localStorage.setItem('kohaus-dashboard-properties-v1', JSON.stringify([
    { ...property, photos: [{ url: 'https://example.com/first.jpg' }] },
    { ...property, id: 'second-match', title: 'Second matching apartment', reference: 'SECOND', photos: [{ url: 'https://example.com/second.jpg' }] },
  ]))
  window.localStorage.setItem('kohaus-dashboard-clients-v1', JSON.stringify([{
    id: 'one-client', language:'pt', phone:'+34612345678', name: 'Ana', surname: 'Silva', status: 'new', operation: 'comprar', types: ['apartamento'], destinations: ['barcelona'],
  }]))
  renderApp('/?view=dashboard&section=opportunities&lang=en')
  expect(await screen.findByRole('img', { name: property.title })).toHaveAttribute('src', 'https://example.com/first.jpg')
  expect(screen.getByRole('img', { name: 'Second matching apartment' })).toHaveAttribute('src', 'https://example.com/second.jpg')
  expect(screen.getAllByRole('heading', { name: 'Ana Silva' })).toHaveLength(1)
  const clientCard=screen.getByRole('heading',{name:'Ana Silva'}).closest('article')
  expect(within(clientCard).getAllByRole('listitem')).toHaveLength(2)
  const user=userEvent.setup()
  await user.click(screen.getByRole('button',{name:'Property',exact:true}))
  await user.click(within(screen.getByRole('listbox')).getByRole('button',{name:/SECOND · Second/}))
  expect(within(clientCard).getAllByRole('listitem')).toHaveLength(1)
  const link=within(clientCard).getByRole('link',{name:'Send opportunities on WhatsApp (2)'})
  const message=new URL(link.href).searchParams.get('text')
  expect(message).toContain('Olá, Ana!')
  expect(message).toContain('TEST-BCN-1')
  expect(message).toContain('SECOND')
  expect(message).toContain('lang=pt')

})

it('uses the shared catalogue layout for off-market sale and rental listings',async()=>{
 window.localStorage.setItem('kohaus-dashboard-properties-v1',JSON.stringify(PROPERTY_FIXTURES.map((p,i)=>({...p,offMarket:i!==1,photos:[{url:'https://example.com/real-property.jpg'}]}))))
 const {container}=renderApp('/?view=off-market&lang=en')
 await waitFor(()=>expect(container.querySelectorAll('.listing-card')).toHaveLength(2))
 expect(container.querySelector('.catalog-toolbar')).toBeInTheDocument()
 expect(container.querySelector('.catalog-filter-strip')).toBeInTheDocument()
 expect(container.innerHTML).not.toContain('real-property.jpg')
 expect(screen.getAllByRole('button',{name:'Request information'})).toHaveLength(2)
})

it('records a client call and shows it again after navigating back to the list',async()=>{
  const user=userEvent.setup()
  localStorage.setItem('kohaus-dashboard-clients-v1',JSON.stringify([{id:'contact-1',name:'Ana',surname:'Silva',operation:'comprar',status:'new',types:[],destinations:[],history:[]}]))
  renderApp('/?view=dashboard&section=clients&lang=en')
  await selectRecordAction(user, (await screen.findByRole('heading', { name: 'Ana Silva' })).closest('article'), 'Internal history')
  await user.type(screen.getByLabelText('Description'),'Confirmed the viewing by phone')
  await user.click(screen.getByRole('button',{name:'Save'}))
  expect(await screen.findByText('Confirmed the viewing by phone')).toBeInTheDocument()
  await user.click(screen.getByRole('button',{name:'Back'}))
  await selectRecordAction(user, screen.getByRole('heading', { name: 'Ana Silva' }).closest('article'), 'Internal history')
  expect(await screen.findByText('Confirmed the viewing by phone')).toBeInTheDocument()
})

it('schedules a client follow-up from history and opens today’s task from the daily agenda', async () => {
  const user=userEvent.setup()
  const agendaDate = visitLocalTime(new Date()).slice(0, 10)
  localStorage.setItem('kohaus-dashboard-clients-v1',JSON.stringify([{id:'ana',name:'Ana',surname:'Silva',status:'new',operation:'comprar',types:[],destinations:[],history:[]}]))
  renderApp('/?view=dashboard&section=clients&lang=en')
  await selectRecordAction(user, (await screen.findByRole('heading', { name: 'Ana Silva' })).closest('article'), 'Internal history')
  await user.click(screen.getByRole('button',{name:'Schedule next contact'}))
  const editor=within(await screen.findByRole('dialog'))
  expect(editor.getByLabelText('Client')).toHaveValue('ana')
  fireEvent.change(editor.getByLabelText('Due date'),{target:{value:agendaDate}})
  await user.click(editor.getByRole('button',{name:'Save task'}))
  await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  await user.click(screen.getByRole('button',{name:'Dashboard',exact:true}))
  const taskStatus = await screen.findByRole('combobox',{name:/Task status: Follow up · Ana Silva/})
  await user.selectOptions(taskStatus,'completed')
  await waitFor(()=>expect(taskStatus).toHaveValue('completed'))
  expect(JSON.parse(localStorage.getItem('kohaus-dashboard-tasks-v1'))[0].status).toBe('completed')
  await user.click(await screen.findByRole('button',{name:/Follow up · Ana Silva/}))
  expect(within(await screen.findByRole('dialog')).getByLabelText('Due date')).toHaveValue(agendaDate)
})
